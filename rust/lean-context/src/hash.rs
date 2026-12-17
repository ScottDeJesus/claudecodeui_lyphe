//! The one hash the service uses: blake3, as lowercase hex.

pub fn hex(bytes: &[u8]) -> String {
    blake3::hash(bytes).to_hex().to_string()
}
