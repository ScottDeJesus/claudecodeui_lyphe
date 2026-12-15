// protects: deploy/llama-tier/build.sh, /opt/llama.cpp-b13084
// writes: none
// llama-chat's build, /opt/llama.cpp-b13084, stays as it stood on 2026-12-15 before ssd-context-store phase 4 built and installed the
// tier beside it ("it never writes under /opt/llama.cpp-b13084"): every folder, link target, file size and sha256 under it matches the
// manifest below, taken then; nothing added, nothing gone. Read and hashed, never written.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = "/opt/llama.cpp-b13084";
const BASELINE = {
 "LICENSE": "f:1078:94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d",
 "ggml-rpc-server": "f:195536:a8a238a73da848562e08256364fe983b143e343beab89585981af2d56c8c9dde",
 "libggml-base.so": "l:libggml-base.so.1",
 "libggml-base.so.1": "l:libggml-base.so.1.2.0",
 "libggml-base.so.1.2.0": "f:951992:425e1596f9994b9645c90610b4e968d2c2100d8fb5526400476065ca1a351f44",
 "libggml-cpu-alderlake.so": "f:1481656:cb82f48dfd03a9fcf434ed798a20aeb98e1429a34e28762db9d45f114e1680d3",
 "libggml-cpu-cannonlake.so": "f:1640576:1b94070f092e4655ff905dd3417ec4623e9af4277a25021d697d50ab401c1400",
 "libggml-cpu-cascadelake.so": "f:1660760:ea10b5e2c757b4565ae070423488a627259c29ecb45f288293942f8d804097bf",
 "libggml-cpu-cooperlake.so": "f:1660832:33f058a496f34135b578a1664561e6ab980874f14b3882e29369ae2c67615904",
 "libggml-cpu-haswell.so": "f:1485752:19b3d7ebf31cfb525792c4f7716d41300fb5c30587aaecf321716867907f7051",
 "libggml-cpu-icelake.so": "f:1660760:b4e536ca2cf75e192a5dd6ff1114bd01422b458a35d06ea2a580ad03a356f7c1",
 "libggml-cpu-ivybridge.so": "f:1421376:f8c5c3aea3ec8ce3bf0526caa83c17f93f7245d496cd5753a0e86ef53e2f3645",
 "libggml-cpu-piledriver.so": "f:1417248:41aa766d0e90f91fa996a41ec57160090c4340b0ad9427a12252058773b3afe8",
 "libggml-cpu-sandybridge.so": "f:1390504:f56a87a7e364c1c212717170f692ebbe67bf496e4480397b06d4a664ed6fe24e",
 "libggml-cpu-sapphirerapids.so": "f:1923040:ffd6ab5657d05ebc7ea6bd45bf67b5b191f18745e18ef9bb179326cefe8598a8",
 "libggml-cpu-skylakex.so": "f:1640576:9630213a99658ab7b0d220075cbb374ef291bef0a475ead3dfb376940db9caee",
 "libggml-cpu-sse42.so": "f:998264:69ab68c2d2bb4402e585315ed76eaf901bd8427c99f3dbad303a5171981911ef",
 "libggml-cpu-x64.so": "f:998272:7a2ead467710ed227b6120df270aa5928e487dfd53545c38e15cf1e6a135f201",
 "libggml-cpu-zen4.so": "f:1660832:0cd1a73f92eb164763fcaf4269bc8c89d1200e3c22a0502a3fc7e72b9107f14a",
 "libggml-rpc.so": "f:339584:8fbbff37e000c565c0c238f2c390013fbbcd6f1c299532ae91e55e5b7780cdd5",
 "libggml-vulkan.so": "f:42550048:4ab8a5450ccee182b10449558765e5cd589f8ed06da84d267cbcc383a7aca33d",
 "libggml.so": "l:libggml.so.1",
 "libggml.so.1": "l:libggml.so.1.2.0",
 "libggml.so.1.2.0": "f:51040:cfe565e41d23150d9ca766e40f915d1d6e0d8c45bce154ca53a2028dd39c8583",
 "libllama-batched-bench-impl.so": "f:48904:929ed97bc4373f18eb09ede1a6d6ded4aafa3657cdce7fd849b94e9e22ed4bb4",
 "libllama-bench-impl.so": "f:491032:3ef1c9a0800eaa928c83fe250c1e4232e009275bfa5841826916a7c65da6c9ff",
 "libllama-cli-impl.so": "f:285744:f64b22f559e1ca0aa37103798a657ff39cfa1e8547a07e96ee6fcfa697977fce",
 "libllama-common.so": "l:libllama-common.so.1",
 "libllama-common.so.1": "l:libllama-common.so.1.1.1",
 "libllama-common.so.1.1.1": "f:7402064:ee1deaff378f3eac525da94f6ff3b0c2ec43d88ec77b5880422f929df63cf64c",
 "libllama-completion-impl.so": "f:150832:9581b4aac8db5ea71335eb406054334c9b5e74a4e5978be42534dca4a380f342",
 "libllama-fit-params-impl.so": "f:44304:8de42a9ae7007a80369d3179fa8c3b4b046368de54aef5dfff4ea4a1ca2c9e52",
 "libllama-perplexity-impl.so": "f:171912:3e20882ae11dab1e8c1a5c0380efa77e6874ce50ae511a5be8c723a4f0e36f29",
 "libllama-quantize-impl.so": "f:107608:bd7b395d47baa66f75f260ce6da831ff784e718e6752c0a1c7510077989f0e45",
 "libllama-server-impl.so": "f:8320144:df217f08dc9c17f8443c946702e696706dbe159f072d50308624364b67940391",
 "libllama.so": "l:libllama.so.1",
 "libllama.so.1": "l:libllama.so.1.1.1",
 "libllama.so.1.1.1": "f:6103624:de5551b35295d5b4984dbba1d873b2ce36f96ef9617c9dce7275d44c2bddeee0",
 "libmtmd.so": "l:libmtmd.so.1",
 "libmtmd.so.1": "l:libmtmd.so.1.1.1",
 "libmtmd.so.1.1.1": "f:3081360:f01b9aab8501902f027cebb6cc910c9f081910f831095f3d16c128d58f358034",
 "llama": "f:62376:a928de5920e8854af4f37954eccbb7c7a84aa2362617aa6fedfd498e371fff6f",
 "llama-batched-bench": "f:15976:3b70e62c5c5cf43c8c436622a845ad4b80c01837d6ba3a10c90e39b219bbd2ab",
 "llama-bench": "f:17864:1060f87044b68d13974f7847400befc3e4c5a3f0f1e0399f830d98a316e62598",
 "llama-cli": "f:1603752:1d59f6415eb55a4ac3a6b5fa6686bffa415e5f53baa769371f2c8271e5c2bd2a",
 "llama-completion": "f:15968:7119bef261611b26f326f7c4da4dc3fdeb7bb28e2faf1ec392bda7b21215ef52",
 "llama-connect": "f:9868336:d4c647c6315f018ff4c0d74dc7cae824b60d8c43234a10bdf42154b70c9a507a",
 "llama-fit-params": "f:15968:b2ad073a0c093706e5dfdfe2c9864d199ed921e49ea0383a7d0013e2ad8a81c8",
 "llama-gemma3-cli": "f:16952:053ff1b820407b8a1836b0b05d1ffcc91e56b6531f08d9b00b8dfb97a41de294",
 "llama-gguf-split": "f:48264:3efc08121306b545b693c66017e1dff81e37bb9917d623bc95c4ad7bd88dd620",
 "llama-imatrix": "f:225384:0b36dcb9902f6dc8f98f615ebd0a31951afbbbc0922f7e4540ef16150c135ccc",
 "llama-llava-cli": "f:16952:053ff1b820407b8a1836b0b05d1ffcc91e56b6531f08d9b00b8dfb97a41de294",
 "llama-minicpmv-cli": "f:16952:053ff1b820407b8a1836b0b05d1ffcc91e56b6531f08d9b00b8dfb97a41de294",
 "llama-mtmd-cli": "f:101376:91bd1726aa1417cbc1f5462bf4a2098fb712854e108183cd3bb4071a2ecea779",
 "llama-mtmd-debug": "f:58472:f1d424780f9ff919a6c5e4583d27ef1f0cfa1836aa8013779f74f8283d38a211",
 "llama-perplexity": "f:15968:1c06240ed8594fd377d655aef2dab0865431e3e779c06638474c96b38e6d74a0",
 "llama-quantize": "f:17864:c38ee97364d80ad9a0f1f355987abe64ef804da781cf2e767ad3b31ccf529c3a",
 "llama-qwen2vl-cli": "f:16952:053ff1b820407b8a1836b0b05d1ffcc91e56b6531f08d9b00b8dfb97a41de294",
 "llama-results": "f:54360:b3657879aaa82b4f4412bbad1c839b586daf9ea9af3b3ad343fdfb5b35b4b97b",
 "llama-server": "f:30840:9dc9d256dd177b9a630eaaf820cfa2ab654e404028162baee368422765a9b454",
 "llama-tokenize": "f:45168:c8161f2ae7f2badb9432f13dd0f3d801537031b8b9127c3b65018c16870a1b97",
 "llama-tts": "f:55072:1f36ddd442cf4da8091305a368063ada029388f23ebd798a02365eb3ae604b56"
};

const sha = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function walk() {
  const out = {};
  const go = (rel) => {
    for (const n of fs.readdirSync(path.join(ROOT, rel)).sort()) {
      const r = rel ? rel + "/" + n : n;
      const p = path.join(ROOT, r);
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink()) out[r] = "l:" + fs.readlinkSync(p);
      else if (st.isDirectory()) { out[r] = "d"; go(r); }
      else out[r] = "f:" + st.size + ":" + sha(p);
    }
  };
  go("");
  return out;
}

runCase(async () => {
  if (!fs.existsSync(ROOT)) return broken(ROOT + " is gone");
  const now = walk();
  const changed = [], gone = [], added = [];
  for (const [k, v] of Object.entries(BASELINE)) { if (!(k in now)) gone.push(k); else if (now[k] !== v) changed.push(k); }
  for (const k of Object.keys(now)) if (!(k in BASELINE)) added.push(k);
  const wrong = [];
  if (changed.length) wrong.push(changed.length + " changed: " + changed.slice(0, 5).join(", "));
  if (gone.length) wrong.push(gone.length + " gone: " + gone.slice(0, 5).join(", "));
  if (added.length) wrong.push(added.length + " added: " + added.slice(0, 5).join(", "));
  if (wrong.length) return broken(ROOT + " differs from its 2026-12-15 manifest: " + wrong.join("; "));
  return held(Object.keys(now).length + " paths under " + ROOT + " match the 2026-12-15 manifest");
});
