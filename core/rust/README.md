# AgentReach numerical kernel

Use a current stable Rust toolchain. The tests import the same golden JSON as the Web tests and the synthetic Android serializer fixture. The core is independent of the platform clients.

```powershell
Set-Location core/rust
cargo test --workspace --locked
cargo fmt --check
cargo clippy --all-targets --locked -- -D warnings
python scripts/verify_math.py

rustup target add wasm32-unknown-unknown
cargo build --locked --release --target wasm32-unknown-unknown
# Install wasm-bindgen-cli matching Cargo.lock if absent.
cargo install wasm-bindgen-cli --version 0.2.130 --locked
wasm-bindgen --target web --out-dir target/wasm-web target/wasm32-unknown-unknown/release/agentreach_numerics.wasm
node scripts/wasm-smoke.mjs
```

For a checkout containing the local Windows toolchain, set these variables in the current PowerShell before running the above commands from core/rust.

```powershell
$env:RUSTUP_HOME = "$PWD\.tools\rustup"
$env:CARGO_HOME = "$PWD\.tools\cargo"
$env:Path = "$env:CARGO_HOME\bin;$env:Path"
```

The evaluate function accepts a UTF-8 JSON string up to 256 KiB. Responses contain either value or error. Inputs use explicit physical units. Angles are arcminutes except obliquity in degrees. Pareto returns original indices minimizing cost and maximizing angular size while retaining ties. The CLI example accepts newline-delimited requests.

```json
{"op":"angular","height_m":0.03,"distance_m":10.0}
{"op":"bounds","height_m":[0.029,0.031],"distance_m":[9.5,10.5]}
{"op":"feasibility","interval_arcmin":null,"target_arcmin":12}
{"op":"pareto","candidates":[{"angle":12,"cost":0.5},{"angle":10,"cost":0.6}]}
```

Relative contrast expects normalized ordered readings after exposure and clipping checks. Interval bounds cover declared independent input limits only. Pair comparison requires an explicit confirmation and comparable, ordered AR1 captures. Camera deltas alone cannot establish a recognition gain. There is no trained model in this crate.
