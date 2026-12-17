#!/usr/bin/env bash
# Builds the tiered llama.cpp (the pinned upstream + deploy/llama-tier/patches/*.patch + the kv-tier store)
# and installs it into /opt/llama.cpp-b13396-kvtier. Documented in docstore row MAN-746.
#
# Safe to run again: every step converges (apt is skipped when installed, the clone is reset to the pin,
# patches are re-applied on the clean tree, cmake/ninja rebuild what changed, the install overwrites).
# It never writes under /opt/llama.cpp-b13084, which llama-chat runs from.
#
# Environment: LLAMA_TIER_JOBS (the most parallel compile jobs, default 4). The compile takes one job per 1.5 GiB of
# MemAvailable above a 4 GiB floor, at least one: this box has 16 cores but its RAM is shared with llama-chat's host
# side, a Vulkan build's compilers take a gigabyte or more each, and earlyoom (MAN-434) ends llama-server at 6% free.
set -euo pipefail

readonly UPSTREAM_URL="https://github.com/ggml-org/llama.cpp"
readonly PIN_COMMIT="1d6ca271c632aba11d94a1246e1336da5986b678"
readonly PIN_BUILD_NUMBER="13396"   # a depth-1 clone has one commit, so git cannot count the build number
readonly INSTALL_DIR="/opt/llama.cpp-b13396-kvtier"
readonly INSTALL_OWNER="lyphe:lyphe"
readonly APT_PACKAGES=(libvulkan-dev glslc spirv-headers cmake ninja-build)
readonly CARGO="$HOME/.cargo/bin/cargo"
readonly UNIT_NAME="llama-chat-tier.service"
readonly UNIT_DIR="/etc/systemd/system"
readonly MAX_JOBS="${LLAMA_TIER_JOBS:-4}"
readonly MEM_FLOOR_KIB=$((4 * 1024 * 1024))      # kept free for the box
readonly MEM_PER_JOB_KIB=$((3 * 1024 * 1024 / 2)) # 1.5 GiB

readonly HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly REPO_DIR="$(cd "$HERE/../.." && pwd)"
readonly WORK_DIR="$HOME/.cache/llama-tier"
readonly SRC_DIR="$WORK_DIR/src"
readonly BUILD_DIR="$WORK_DIR/build"
readonly KV_TIER_MANIFEST="$REPO_DIR/rust/kv-tier/Cargo.toml"
readonly KV_TIER_LIB="$REPO_DIR/rust/kv-tier/target/release/libkv_tier.a"

main() {
    refuse_the_running_install
    install_apt_packages
    fetch_pinned_source
    apply_patches
    build_store
    configure_and_build
    install_build
    install_unit
    log "installed $INSTALL_DIR"
}

log() { echo "llama-tier: $*"; }

refuse_the_running_install() {
    case "$INSTALL_DIR" in
        /opt/llama.cpp-b13084*) echo "llama-tier: refusing to write under llama-chat's install" >&2; exit 1 ;;
    esac
}

install_apt_packages() {
    local missing=()
    local package
    for package in "${APT_PACKAGES[@]}"; do
        dpkg -s "$package" >/dev/null 2>&1 || missing+=("$package")
    done
    if [ "${#missing[@]}" -eq 0 ]; then
        log "apt packages already installed: ${APT_PACKAGES[*]}"
        return
    fi
    log "apt simulation (the new packages are the Inst lines):"
    apt-get -s install --no-install-recommends "${APT_PACKAGES[@]}" | grep -E '^(Inst|The following NEW|[0-9]+ upgraded)' || true
    sudo apt-get install -y --no-install-recommends "${APT_PACKAGES[@]}"
}

fetch_pinned_source() {
    mkdir -p "$SRC_DIR"
    cd "$SRC_DIR"
    [ -d .git ] || git init -q .
    git remote get-url origin >/dev/null 2>&1 || git remote add origin "$UPSTREAM_URL"
    if ! git cat-file -e "$PIN_COMMIT^{commit}" 2>/dev/null; then
        log "fetching $PIN_COMMIT (depth 1)"
        git fetch -q --depth 1 origin "$PIN_COMMIT"
    fi
    # A patch that failed to apply leaves .git/rebase-apply, which neither reset nor clean removes and which
    # makes every later git am refuse; abort it so a run after a fixed patch starts clean.
    git am --abort >/dev/null 2>&1 || true
    git checkout -q --detach --force "$PIN_COMMIT"
    git reset -q --hard "$PIN_COMMIT"
    git clean -qfdx
    log "source at $(git rev-parse HEAD)"
}

apply_patches() {
    local patches=("$HERE"/patches/*.patch)
    if [ ! -e "${patches[0]}" ]; then
        log "patch set is empty"
        return
    fi
    cd "$SRC_DIR"
    # git am records a commit, so it needs a committer; the patches carry their own authors.
    export GIT_COMMITTER_NAME="llama-tier build" GIT_COMMITTER_EMAIL="llama-tier@localhost"
    local patch
    for patch in "${patches[@]}"; do   # the glob sorts by name
        log "applying $(basename "$patch")"
        git am --quiet "$patch"
    done
}

build_store() {
    log "building the store"
    # rustup picks the toolchain from rust/rust-toolchain.toml by the working directory, not by --manifest-path.
    (cd "$(dirname "$KV_TIER_MANIFEST")" && "$CARGO" build --release --locked --manifest-path "$KV_TIER_MANIFEST")
    [ -f "$KV_TIER_LIB" ] || { echo "llama-tier: $KV_TIER_LIB was not produced" >&2; exit 1; }
}

# One job per 1.5 GiB of MemAvailable above the floor, at least one, at most MAX_JOBS; sets JOBS.
choose_jobs() {
    local available_kib
    available_kib="$(awk '/^MemAvailable:/ { print $2 }' /proc/meminfo)"
    JOBS=$(( (available_kib - MEM_FLOOR_KIB) / MEM_PER_JOB_KIB ))
    [ "$JOBS" -ge 1 ] || JOBS=1
    [ "$JOBS" -le "$MAX_JOBS" ] || JOBS="$MAX_JOBS"
    log "MemAvailable $((available_kib / 1024)) MiB, floor $((MEM_FLOOR_KIB / 1024)) MiB: $JOBS compile job(s) (at most $MAX_JOBS)"
}

# The layout mirrors /opt/llama.cpp-b13084: shared libraries, every ggml backend as a loadable module and the
# binaries all in one folder (ggml loads its backends from the binary's folder), RUNPATH $ORIGIN.
configure_and_build() {
    log "configuring (Vulkan, kv-tier on)"
    cmake -S "$SRC_DIR" -B "$BUILD_DIR" -G Ninja \
        -DCMAKE_BUILD_TYPE=Release \
        -DBUILD_SHARED_LIBS=ON \
        -DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON -DGGML_NATIVE=OFF \
        -DGGML_VULKAN=ON -DGGML_RPC=ON \
        -DLLAMA_KV_TIER=ON -DKV_TIER_LIB="$KV_TIER_LIB" \
        -DLLAMA_BUILD_NUMBER="$PIN_BUILD_NUMBER" -DLLAMA_BUILD_COMMIT="${PIN_COMMIT:0:9}" \
        -DCMAKE_INSTALL_PREFIX="$INSTALL_DIR" -DCMAKE_INSTALL_BINDIR=. -DCMAKE_INSTALL_LIBDIR=. \
        -DCMAKE_INSTALL_RPATH='$ORIGIN'
    choose_jobs
    log "building with $JOBS jobs"
    nice -n 15 cmake --build "$BUILD_DIR" -j "$JOBS"
}

install_build() {
    sudo mkdir -p "$INSTALL_DIR"
    sudo chown "$INSTALL_OWNER" "$INSTALL_DIR"
    cmake --install "$BUILD_DIR"
    # The window runs the backend-ops test from the install folder, beside the Vulkan module it checks.
    install -m 0755 "$BUILD_DIR/bin/test-backend-ops" "$INSTALL_DIR/test-backend-ops"
}

# The unit is installed, never enabled or started: llama-chat holds the card, and starting the tier unit
# (sudo systemctl start llama-chat-tier) is the operator's switch, which stops llama-chat.
install_unit() {
    sudo install -m 0644 "$HERE/$UNIT_NAME" "$UNIT_DIR/$UNIT_NAME"
    sudo systemctl daemon-reload
    log "installed $UNIT_DIR/$UNIT_NAME (not enabled, not started)"
}

main "$@"
