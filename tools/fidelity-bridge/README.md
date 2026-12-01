# FidelityFX WebAssembly bridge

The bridge uses `sp-fidelity` to run independent FSR 2 and FSR 3.1.4 upscalers. It creates the browser GPU device used by both Three.js and Rust wgpu. Three.js owns the color and motion textures. The JavaScript adapter converts its depth attachment to `r32float` on the GPU and supplies the existing spray mask. The bridge borrows those textures and writes to the Three.js output texture. No pixels pass through JavaScript or WebAssembly memory during a frame.

`Cargo.lock` pins the dependencies and the `sp-fidelity` revision. The generated files are shipped with the static game and loaded when either of the two algorithms is selected.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.129 --locked
cargo build --manifest-path tools/fidelity-bridge/Cargo.toml --locked --release --target wasm32-unknown-unknown
wasm-bindgen --target web --no-typescript --out-dir vendor/webgpu/fidelity tools/fidelity-bridge/target/wasm32-unknown-unknown/release/haisi_fidelity.wasm
```

The build was verified with Rust 1.100.1. The branch uses the browser WebGPU backend of wgpu 30.0.1. See the bundled [upstream license](../../vendor/webgpu/fidelity/LICENSE.txt) and [dependency notices](../../vendor/webgpu/fidelity/THIRD-PARTY-NOTICES.txt).
