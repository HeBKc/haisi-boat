var Ee = Object.defineProperty;
var Le = (n, e, t) => e in n ? Ee(n, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : n[e] = t;
var s = (n, e, t) => Le(n, typeof e != "symbol" ? e + "" : e, t);
import { Matrix4 as q, NoColorSpace as W, RGBAFormat as Y, HalfFloatType as X, UnsignedByteType as Me, RedFormat as ve, FloatType as xe, NearestFilter as U, Vector2 as D, DataTexture as Re } from "./three.webgpu.js";
import * as w from "./three.webgpu.js";
import { StorageTexture as K, TempNode as be, NodeUpdateType as ye, TSL as Ae } from "./three.webgpu.js";
import { mrt as $, velocity as I, output as J, uniform as Q, mix as we, texture as ne, passTexture as Se, nodeObject as ee, convertToTexture as N, pass as ke } from "./three.tsl.js";
const le = /* @__PURE__ */ new WeakMap(), Ie = 4;
function Oe(n) {
  let e = le.get(n);
  if (e) return e;
  e = { modules: /* @__PURE__ */ new Map(), pipelines: /* @__PURE__ */ new Map(), queue: [], active: 0, lost: !1 }, le.set(n, e);
  const t = e;
  return n.lost.then(() => {
    t.lost = !0, t.modules.clear(), t.pipelines.clear();
    for (const i of t.queue.splice(0)) i();
  }), e;
}
function Ge(n, e, t, i) {
  const r = Oe(n);
  if (r.lost) return Promise.reject(new Error("@pmndrs/upscaler: GPU device lost."));
  const a = Object.fromEntries(Object.entries(i.constants ?? {}).sort(([h], [c]) => h.localeCompare(c))), o = JSON.stringify([t, "main", "auto", Object.entries(a).map(
    ([h, c]) => [h, typeof c, Object.is(c, -0) ? "-0" : String(c)]
  )]), l = r.pipelines.get(o);
  if (l) return l;
  const u = new Promise((h, c) => {
    const d = () => {
      if (r.lost) {
        c(new Error("@pmndrs/upscaler: GPU device lost."));
        return;
      }
      r.active++, (async () => {
        var m;
        try {
          let p = r.modules.get(t);
          p || (p = n.createShaderModule({ label: `upscale-${e}`, code: t }), r.modules.set(t, p));
          const f = await n.createComputePipelineAsync({
            label: `upscale-${e}`,
            layout: "auto",
            compute: { module: p, entryPoint: "main", constants: a }
          });
          if (r.lost) throw new Error("@pmndrs/upscaler: GPU device lost.");
          h(f);
        } catch (p) {
          c(p);
        } finally {
          r.active--, r.lost || (m = r.queue.shift()) == null || m();
        }
      })();
    };
    r.active < Ie ? d() : r.queue.push(d);
  });
  return r.pipelines.set(o, u), u.catch(() => {
    r.pipelines.get(o) === u && r.pipelines.delete(o), r.modules.delete(t);
  }), u;
}
const A = class A {
  constructor(e, t, i, r = {}) {
    s(this, "label");
    s(this, "pipeline");
    s(this, "metadata");
    s(this, "_device");
    this._device = e, this.label = t, this.metadata = Object.freeze({
      shaderKey: r.shaderKey ?? `baseline:${t}`,
      constants: Object.freeze({ ...r.constants }),
      assembledChunks: Object.freeze([...r.assembledChunks ?? []])
    }), this.pipeline = i;
  }
  static async create(e, t, i, r = {}) {
    const a = {
      ...r,
      constants: { ...r.constants },
      assembledChunks: [...r.assembledChunks ?? []]
    };
    return new A(e, t, await Ge(e, t, i, a), a);
  }
  /**
   * Creates a bind group for this pass's group 0.
   * @param entries - Resources in binding order (buffer/view/sampler)
   * @returns The bind group, valid until any bound resource is destroyed
   */
  createBindGroup(e) {
    return this._device.createBindGroup({
      label: `upscale-${this.label}`,
      layout: this.pipeline.getBindGroupLayout(0),
      entries: e.map((t, i) => ({ binding: i, resource: t }))
    });
  }
  /**
   * Encodes this pass covering `width`×`height` invocations.
   * @param encoder - Active compute pass encoder
   * @param bindGroup - Bind group created via {@link createBindGroup}
   * @param width - Grid width in pixels
   * @param height - Grid height in pixels
   */
  dispatch(e, t, i, r) {
    const a = A.WORKGROUP_SIZE;
    e.setPipeline(this.pipeline), e.setBindGroup(0, t), e.dispatchWorkgroups(Math.ceil(i / a), Math.ceil(r / a));
  }
};
s(A, "WORKGROUP_SIZE", 8);
let F = A;
class De extends Error {
  /**
   * @param surface - The imperative API whose initialization is required
   * @param reason - Preparation is incomplete or the device was lost
   */
  constructor(t = "Upscaler", i = "preparing") {
    super(i === "device-lost" ? "@pmndrs/upscaler: GPU device lost; recreate the renderer and " + t + " before dispatch." : "@pmndrs/upscaler: " + (t === "MomentsPass" ? "await MomentsPass.init() after configure() before dispatch()." : "await init() (or prepare()) after configure() before dispatch.") + " Initialization is asynchronous; migrate the old immediate-dispatch pattern.");
    /** Stable diagnostic code for consumers that cannot use instanceof across bundles. */
    s(this, "code", "UPSCALER_NOT_READY");
    this.surface = t, this.reason = i, this.name = "UpscalerNotReadyError";
  }
}
const ce = /* @__PURE__ */ new WeakSet();
function Ce(n, e, t = "preparing") {
  const i = new De(e, t);
  return ce.has(n) || (ce.add(n), console.warn(i.message)), i;
}
const k = class k {
  constructor(e) {
    s(this, "buffer");
    s(this, "_data", new ArrayBuffer(k.SIZE));
    s(this, "_f32", new Float32Array(this._data));
    s(this, "_u32", new Uint32Array(this._data));
    s(this, "_device");
    this._device = e, this._u32[23] = 32, this.buffer = e.createBuffer({
      label: "upscale-constants",
      size: k.SIZE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
  }
  //* Field Setters (f32 indices match WGSL byte offsets / 4)
  setRenderSize(e, t) {
    this._f32[0] = e, this._f32[1] = t, this._f32[4] = 1 / e, this._f32[5] = 1 / t;
  }
  setDisplaySize(e, t) {
    this._f32[2] = e, this._f32[3] = t, this._f32[6] = 1 / e, this._f32[7] = 1 / t;
  }
  setJitter(e, t, i, r) {
    this._f32[8] = e, this._f32[9] = t, this._f32[10] = i, this._f32[11] = r;
  }
  setMotionScale(e, t) {
    this._f32[12] = e, this._f32[13] = t;
  }
  setDepthNearFar(e, t) {
    this._f32[14] = e, this._f32[15] = t;
  }
  setSharpness(e) {
    this._f32[16] = e;
  }
  setMaxAccumulation(e) {
    this._f32[17] = e;
  }
  setExposure(e) {
    this._f32[18] = e;
  }
  setDeltaTime(e) {
    this._f32[19] = e;
  }
  setFlags(e) {
    this._u32[20] = e;
  }
  setFrameIndex(e) {
    this._u32[21] = e;
  }
  setDebugMode(e) {
    this._u32[22] = e;
  }
  /** Uploads the staged values to the GPU. Call once per frame before dispatch. */
  upload() {
    this._device.queue.writeBuffer(this.buffer, 0, this._data);
  }
  dispose() {
    this.buffer.destroy();
  }
};
/** Uniform block size. 96 bytes of payload, padded to a round 256. */
s(k, "SIZE", 256);
let L = k;
const P = class P {
  constructor(e) {
    /**
     * Settles once the allocation error scopes resolve — whether the timer
     * came up healthy or disabled itself. Never rejects.
     */
    s(this, "ready");
    s(this, "_device");
    s(this, "_slots", []);
    s(this, "_status");
    s(this, "_active", null);
    s(this, "_results", /* @__PURE__ */ new Map());
    // The frame whose samples are being collected: a split frame's two submits
    // land here one at a time and publish together once the last one reads back.
    s(this, "_building", null);
    s(this, "_samples", []);
    s(this, "_nextFrameTag", null);
    s(this, "_sequence", 0);
    s(this, "_latestCompletedSequence", -1);
    s(this, "_epoch", 0);
    s(this, "_authoritative", !1);
    s(this, "_authoritativeError", null);
    s(this, "_disposed", !1);
    if (this._device = e, !e.features.has("timestamp-query")) {
      this._status = "unsupported", this.ready = Promise.resolve();
      return;
    }
    this._status = "pending", e.pushErrorScope("out-of-memory"), e.pushErrorScope("validation");
    let t = null;
    try {
      const a = P.MAX_PASSES * 2;
      for (let o = 0; o < P.SLOT_COUNT; o++)
        this._slots.push({
          querySet: e.createQuerySet({
            label: `upscale-timer-${o}`,
            type: "timestamp",
            count: a
          }),
          resolveBuffer: e.createBuffer({
            label: `upscale-timer-resolve-${o}`,
            size: a * 8,
            usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
          }),
          readBuffer: e.createBuffer({
            label: `upscale-timer-read-${o}`,
            size: a * 8,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
          }),
          labels: [],
          frameTag: -1,
          frame: -1,
          sequence: -1,
          epoch: 0,
          state: "idle",
          pending: null
        });
    } catch (a) {
      t = a;
    }
    const i = e.popErrorScope(), r = e.popErrorScope();
    this.ready = Promise.all([i, r]).then(
      ([a, o]) => {
        const l = t ?? a ?? o;
        l ? this._fail("allocation failed", l) : this._status === "pending" && (this._status = "ready");
      },
      (a) => this._fail("allocation error scope rejected", a)
    );
  }
  /**
   * Whether this timer can (still) produce timings: `timestamp-query` is
   * supported and nothing has disabled it. Stays true while the allocation
   * is being confirmed — timings simply start once it is.
   */
  get enabled() {
    return this._status === "pending" || this._status === "ready";
  }
  /** Makes the next sample use an explicit deterministic frame tag. */
  setNextFrameTag(e) {
    this._nextFrameTag = e;
  }
  /** Enables benchmark-only hard failures for unavailable or dropped timing. */
  setAuthoritative(e) {
    if (this._authoritative = e, e && !this.enabled) throw this._unavailableError();
  }
  /**
   * Starts timing one submit without replacing the latest completed
   * interactive result.
   * @param frame - The caller's frame index. Submits that share it (a split
   * frame's early and late stage) are reported together in {@link timings};
   * defaults to a fresh index per submit
   */
  beginFrame(e) {
    if (this._active = null, this._throwAuthoritativeError(), !this.enabled) {
      if (this._authoritative) throw this._unavailableError();
      return;
    }
    if (this._status !== "ready") return;
    const t = this._slots.find((i) => i.state === "idle");
    if (!t) {
      if (this._authoritative)
        throw new Error("No fresh GPU timestamp readback slot is available.");
      return;
    }
    t.labels = [], t.frameTag = this._nextFrameTag ?? this._sequence, t.frame = e ?? this._sequence, t.sequence = this._sequence++, t.epoch = this._epoch, t.state = "encoding", this._nextFrameTag = null, this._active = t;
  }
  /**
   * Returns `timestampWrites` for a labeled compute pass.
   * @param label - Stable compute-pass label
   * @returns Timestamp writes for the active frame, when available
   */
  passDescriptor(e) {
    const t = this._active;
    if (!t) return;
    if (t.labels.length >= P.MAX_PASSES) {
      if (this._authoritative) throw new Error("GPU timer pass capacity exceeded.");
      return;
    }
    const i = t.labels.length;
    return t.labels.push(e), {
      querySet: t.querySet,
      beginningOfPassWriteIndex: i * 2,
      endOfPassWriteIndex: i * 2 + 1
    };
  }
  /** Encodes query resolution; call after all passes, before submit. */
  resolve(e) {
    const t = this._active;
    if (!t || t.labels.length === 0 || this._status !== "ready") return;
    const i = t.labels.length * 2;
    e.resolveQuerySet(t.querySet, 0, i, t.resolveBuffer, 0), e.copyBufferToBuffer(t.resolveBuffer, 0, t.readBuffer, 0, i * 8);
  }
  /**
   * Kicks off asynchronous readback into the fresh-sample queue.
   * @param completesFrame - `false` for the early submit of a split frame:
   * its timings are held until the frame's last submit reads back, so
   * {@link timings} never shows half a frame
   */
  readback(e = !0) {
    const t = this._active;
    if (this._active = null, !t) return;
    if (t.labels.length === 0) {
      if (t.state = "idle", this._authoritative) throw new Error("Authoritative GPU frame contained no timed passes.");
      return;
    }
    const i = [...t.labels], r = t.frameTag, a = t.frame, o = t.sequence, l = t.epoch, u = this._authoritative, h = i.length * 2 * 8;
    t.state = "pending", t.pending = t.readBuffer.mapAsync(GPUMapMode.READ, 0, h).then(() => {
      const c = new BigUint64Array(t.readBuffer.getMappedRange(0, h)), d = i.map((m, p) => ({
        label: m,
        milliseconds: Number(c[p * 2 + 1] - c[p * 2]) / 1e6
      }));
      t.readBuffer.unmap(), !(l !== this._epoch || this._disposed) && (this._samples.push({ frameTag: r, sequence: o, passes: d }), !(o <= this._latestCompletedSequence) && (this._latestCompletedSequence = o, this._collect(a, d, e)));
    }).catch((c) => {
      this._disposed || (u && l === this._epoch && (this._authoritativeError = c instanceof Error ? c : new Error(`Authoritative GPU timestamp readback failed: ${String(c)}`)), this._fail("readback failed", c));
    }).finally(() => {
      t.pending = null, t.state = "idle";
    });
  }
  /** Waits until another frame can be timestamped without dropping a sample. */
  async waitForAvailableSlot() {
    if (await this.ready, this._throwAuthoritativeError(), !this.enabled) {
      if (this._authoritative) throw this._unavailableError();
      return;
    }
    for (; !this._slots.some((e) => e.state === "idle"); ) {
      const e = this._slots.flatMap((t) => t.pending ? [t.pending] : []);
      if (e.length === 0) throw new Error("GPU timer slots are unavailable without readbacks.");
      await Promise.race(e), this._throwAuthoritativeError();
    }
  }
  /** Waits for the queue and all timestamp readbacks to settle. */
  async drain() {
    if (await this.ready, !this.enabled) {
      this._throwAuthoritativeError();
      return;
    }
    for (await this._device.queue.onSubmittedWorkDone(); this._slots.some((e) => e.pending); ) {
      const e = this._slots.flatMap((t) => t.pending ? [t.pending] : []);
      await Promise.all(e);
    }
    this._throwAuthoritativeError();
  }
  /** Returns and clears all fresh samples, ordered by submission sequence. */
  takeSamples() {
    const e = this._samples.sort((t, i) => t.sequence - i.sequence);
    return this._samples = [], e;
  }
  /** Clears labels/results and invalidates pending samples from an old graph. */
  reset() {
    this._epoch++, this._active = null, this._results = /* @__PURE__ */ new Map(), this._building = null, this._samples = [], this._nextFrameTag = null, this._latestCompletedSequence = -1, this._authoritativeError = null;
    for (const e of this._slots)
      e.state === "encoding" && (e.state = "idle"), e.labels = [];
  }
  /**
   * Latest complete resolved frame, retained for the interactive readout.
   * Holds exactly the passes that frame encoded: one that stops running
   * drops out with the next frame.
   */
  get timings() {
    return this._results;
  }
  _collect(e, t, i) {
    (!this._building || this._building.frame !== e) && (this._building = { frame: e, passes: /* @__PURE__ */ new Map() });
    for (const r of t) this._building.passes.set(r.label, r.milliseconds);
    i && (this._results = new Map(this._building.passes));
  }
  _throwAuthoritativeError() {
    if (!this._authoritative || !this._authoritativeError) return;
    const e = this._authoritativeError;
    throw this._authoritativeError = null, new Error("Authoritative GPU timestamp readback failed.", { cause: e });
  }
  _unavailableError() {
    return new Error(
      this._status === "failed" ? "Authoritative benchmark timing is unavailable: GPU timer resources failed." : "Authoritative benchmark timing requires timestamp-query support."
    );
  }
  /**
   * Disables the timer for the rest of its lifetime: warns once, attaches
   * no further timestamp work, and frees the (possibly invalid) resources.
   */
  _fail(e, t) {
    if (this._status === "failed" || this._disposed) return;
    this._status = "failed", this._active = null;
    const i = t && typeof t.message == "string" ? t.message.trim() : String(t);
    console.warn(
      `@pmndrs/upscaler: GPU timing disabled — timestamp ${e} (${i}). Rendering is unaffected; gpuTimings will no longer update.`
    ), this._authoritative && !this._authoritativeError && (this._authoritativeError = new Error(`GPU timer ${e}: ${i}`)), this._destroySlots();
  }
  _destroySlots() {
    for (const e of this._slots)
      e.querySet.destroy(), e.resolveBuffer.destroy(), e.readBuffer.destroy();
    this._slots.length = 0;
  }
  dispose() {
    this._disposed = !0, this._epoch++, this._active = null, this._destroySlots();
  }
};
s(P, "MAX_PASSES", 16), s(P, "SLOT_COUNT", 8);
let H = P;
function Z(n) {
  const e = n.backend, t = e == null ? void 0 : e.device;
  if (!t)
    throw new Error(
      "@pmndrs/upscaler: renderer has no GPUDevice. Await renderer.init() and ensure the WebGPU backend is active (not the WebGL fallback)."
    );
  return t;
}
function _(n, e) {
  var r;
  const i = (r = n.backend.get(e)) == null ? void 0 : r.texture;
  if (!i)
    throw new Error(
      `@pmndrs/upscaler: no GPUTexture behind "${e.name || e.uuid}". Render to it once or call renderer.initTexture(texture) before dispatching.`
    );
  return i;
}
function ue(n, e) {
  let t = 0, i = 1 / e, r = n;
  for (; r > 0; )
    t += r % e * i, r = Math.floor(r / e), i /= e;
  return t;
}
function he(n) {
  const e = [];
  for (let t = 1; t <= n; t++)
    e.push([ue(t, 2) - 0.5, ue(t, 3) - 0.5]);
  return e;
}
function de(n) {
  return Math.max(1, Math.round(8 * n * n));
}
class Ne {
  constructor(e) {
    s(this, "_sequence");
    s(this, "_index", 0);
    this._sequence = he(de(e));
  }
  /** Number of phases before the sequence repeats. */
  get phaseCount() {
    return this._sequence.length;
  }
  /**
   * Index of {@link current} in `generateJitterSequence(phaseCount)`,
   * `0 … phaseCount − 1`. {@link advance} moves it on before a frame reads
   * it, so the first frame after a {@link reset} uses phase 1.
   */
  get phaseIndex() {
    return this._index;
  }
  /** The current offset in pixels, `[-0.5, 0.5]²`. */
  get current() {
    return this._sequence[this._index % this._sequence.length];
  }
  /** The previous frame's offset in pixels. */
  get previous() {
    const e = (this._index + this._sequence.length - 1) % this._sequence.length;
    return this._sequence[e];
  }
  /** Advances to the next jitter phase. */
  advance() {
    this._index = (this._index + 1) % this._sequence.length;
  }
  /** Restarts the sequence (e.g. after a history reset). */
  reset() {
    this._index = 0;
  }
  /**
   * Rebuilds the sequence for a new upscale ratio.
   * @param upscaleRatio - displaySize / renderSize
   */
  setRatio(e) {
    this._sequence = he(de(e)), this._index = 0;
  }
}
function Ue(n, e, t, i, r) {
  const a = n.view, o = { camera: n, view: a ? { ...a } : null };
  if (a != null && a.enabled)
    a.offsetX += e * a.width / i, a.offsetY += t * a.height / r;
  else {
    const l = a ?? {
      enabled: !0,
      fullWidth: 1,
      fullHeight: 1,
      offsetX: 0,
      offsetY: 0,
      width: 1,
      height: 1
    };
    l.enabled = !0, l.fullWidth = i, l.fullHeight = r, l.offsetX = e, l.offsetY = t, l.width = i, l.height = r, n.view = l;
  }
  return n.updateProjectionMatrix(), o;
}
function Fe(n) {
  const { camera: e, view: t } = n;
  t === null ? e.view = null : e.view ? Object.assign(e.view, t) : e.view = { ...t }, e.updateProjectionMatrix();
}
var b = /* @__PURE__ */ ((n) => (n.NativeAA = "native-aa", n.Quality = "quality", n.Balanced = "balanced", n.Performance = "performance", n.UltraPerformance = "ultra-performance", n))(b || {}), T = /* @__PURE__ */ ((n) => (n[n.None = 0] = "None", n[n.MotionVectors = 1] = "MotionVectors", n[n.Disocclusion = 2] = "Disocclusion", n[n.Depth = 3] = "Depth", n[n.AccumulationAge = 4] = "AccumulationAge", n[n.Locks = 5] = "Locks", n[n.Exposure = 6] = "Exposure", n[n.ShadingChange = 7] = "ShadingChange", n[n.Reactivity = 8] = "Reactivity", n))(T || {});
const He = {
  [b.NativeAA]: 1,
  [b.Quality]: 1.5,
  [b.Balanced]: 1.7,
  [b.Performance]: 2,
  [b.UltraPerformance]: 3
};
function ze(n, e, t) {
  return {
    width: Math.max(1, Math.floor(n / t)),
    height: Math.max(1, Math.floor(e / t))
  };
}
function B(n) {
  return He[n];
}
const pe = 1, Be = 2, je = 4, Ve = 8, qe = 32, We = 64, Ye = 128, Xe = 256, Ke = 512, $e = 1024, Je = 2048, v = (
  /* wgsl */
  `
struct FsrConstants {
    renderSize      : vec2f,  // offset  0 — jittered render resolution (px)
    displaySize     : vec2f,  // offset  8 — output resolution (px)
    renderSizeInv   : vec2f,  // offset 16
    displaySizeInv  : vec2f,  // offset 24
    jitter          : vec2f,  // offset 32 — current sub-pixel offset (render px, top-left origin)
    jitterPrev      : vec2f,  // offset 40
    motionScale     : vec2f,  // offset 48 — NDC velocity delta -> UV delta (0.5, -0.5)
    depthNearFar    : vec2f,  // offset 56 — camera near/far for linearization
    sharpness       : f32,    // offset 64 — RCAS attenuation 0..1 (1 = sharpest)
    maxAccumulation : f32,    // offset 68 — max history sample count
    exposure        : f32,    // offset 72 — pre-exposure before invertible tonemap
    deltaTime       : f32,    // offset 76 — seconds
    flags           : u32,    // offset 80 — FLAG_* bits
    frameIndex      : u32,    // offset 84
    debugMode       : u32,    // offset 88 — DebugView
    _pad            : u32,    // offset 92
}
@group(0) @binding(0) var<uniform> C : FsrConstants;

const FLAG_RESET : u32 = 1u;
const FLAG_REVERSED_DEPTH : u32 = 2u;
const FLAG_PERSPECTIVE : u32 = 4u;
const FLAG_INPUT_REINHARD : u32 = 8u;
const FLAG_INPUT_DISPLAY : u32 = 16u;
const FLAG_LOCKS : u32 = 32u;
const FLAG_AUTO_EXPOSURE : u32 = 64u;
const FLAG_SHADING_CHANGE : u32 = 128u;
const FLAG_REACTIVE : u32 = 256u;
const FLAG_RCAS_DENOISE : u32 = 512u;
const FLAG_EXTERNAL_EXPOSURE : u32 = 1024u;

fn hasFlag(bit : u32) -> bool { return (C.flags & bit) != 0u; }
`
), O = (
  /* wgsl */
  `
fn luma(c : vec3f) -> f32 {
    return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn rgbToYCoCg(c : vec3f) -> vec3f {
    return vec3f(
         0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
         0.5  * c.r             - 0.5  * c.b,
        -0.25 * c.r + 0.5 * c.g - 0.25 * c.b,
    );
}

fn yCoCgToRgb(c : vec3f) -> vec3f {
    return vec3f(
        c.x + c.y - c.z,
        c.x       + c.z,
        c.x - c.y - c.z,
    );
}
`
), te = (
  /* wgsl */
  `
fn tonemapInvertible(c : vec3f) -> vec3f {
    return c / (1.0 + max(max(c.r, c.g), max(c.b, 0.0)));
}

fn tonemapInvert(c : vec3f) -> vec3f {
    let m = min(max(max(c.r, c.g), max(c.b, 0.0)), 0.999);
    return c / (1.0 - m);
}
`
), Qe = (
  /* wgsl */
  `
fn linearizeDepth(d : f32) -> f32 {
    let near = C.depthNearFar.x;
    let far = C.depthNearFar.y;
    if (!hasFlag(FLAG_PERSPECTIVE)) {
        let t = select(d, 1.0 - d, hasFlag(FLAG_REVERSED_DEPTH));
        return near + t * (far - near);
    }
    if (hasFlag(FLAG_REVERSED_DEPTH)) {
        return (far * near) / (near + d * (far - near));
    }
    return (far * near) / (far - d * (far - near));
}
`
);
function x(...n) {
  const e = /* @__PURE__ */ new Set(), t = [];
  for (const i of n) {
    const r = i.trim();
    r.length === 0 || e.has(r) || (e.add(r), t.push(r));
  }
  return t.join(`

`) + `
`;
}
const Ze = x(
  v,
  O,
  te,
  /* wgsl */
  `
@group(0) @binding(1) var inputColor : texture_2d<f32>;
@group(0) @binding(2) var dilatedMotion : texture_2d<f32>;
@group(0) @binding(3) var masks : texture_2d<f32>;
@group(0) @binding(4) var historyIn : texture_2d<f32>;
@group(0) @binding(5) var linearSampler : sampler;
@group(0) @binding(6) var historyOut : texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var locksIn : texture_2d<f32>;
@group(0) @binding(8) var locksOut : texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var exposureTex : texture_2d<f32>;
@group(0) @binding(10) var reactiveMask : texture_2d<f32>;
@group(0) @binding(11) var exposurePrevTex : texture_2d<f32>;
@group(0) @binding(12) var shadingChangeTex : texture_2d<f32>;

const PI : f32 = 3.14159265358979;
// How hard a fully-reactive pixel snaps to the current frame in the blend.
const REACTIVE_STRENGTH : f32 = 0.9;
// Variance-clip gamma: how many standard deviations of the current
// neighborhood the history may stray before being clipped.
const CLIP_GAMMA : f32 = 1.0;

//* Luminance-stability lock tuning (FSR2/3's thin-feature protection).
// A "lock" marks a stable sub-pixel luminance outlier (a wire, a fence
// picket) and shields it from the variance clip that would otherwise drag its
// bright/dark history toward the darker/brighter neighborhood — the exact
// cause of thin features dimming and shimmering under motion.
const LOCK_DECAY : f32 = 0.08;         // lifetime lost per frame when no feature present
const LOCK_GROW : f32 = 0.5;           // lifetime gained per frame while a feature is present
const LOCK_CONTRAST_LO : f32 = 0.02;   // YCoCg-Y contrast to start treating a pixel as a thin feature
const LOCK_CONTRAST_HI : f32 = 0.12;
const LOCK_PEAK_LO : f32 = 0.6;        // how many neighborhood std-devs marks an outlier
const LOCK_PEAK_HI : f32 = 2.0;
const LOCK_CLAMP_RELAX : f32 = 12.0;   // how much a full lock widens the variance AABB
const LOCK_HISTORY_BOOST : f32 = 0.7;  // how much a full lock favors history in the blend

//* Still-scene convergence relax.
// The variance AABB is built from ONE jitter phase's 3×3 taps, so on
// high-frequency content (sub-texel grid lines, moiré regions) the CONVERGED
// supersampled mean falls outside some phases' boxes — and because the blend
// stores the clipped history back, the buffer is re-snapped to each phase's
// box forever: the still image never stops churning no matter how small alpha
// gets (measured on Q1: disabling the clip drops the same-phase frame diff
// from 0.18 to 0.005). Where rectification has nothing legitimate to catch —
// no motion, converged history, no disocclusion/shading-change/reactivity —
// widen the box so the converged mean survives; any of those signals returns
// the pixel to full rectification. This is the locks mechanism generalized
// (softly, ×9 vs the locks' ×13) from thin features to everywhere.
// Q1-measured (consecutive / same-phase diff): no relax 0.116/0.038 at ×4,
// 0.112/0.018 at ×8, rectification fully off 0.109/0.005.
const STILL_CLAMP_RELAX : f32 = 8.0;   // box widening at full stillness + convergence
const STILL_MOTION_LO : f32 = 0.05;    // render-texel motion where the relax starts fading
const STILL_MOTION_HI : f32 = 0.5;     // ...and where it is fully off

//* Shading-change aging (FSR2/3's "luminance instability").
// The detection itself lives in the dedicated signed-difference pyramid pass
// (shadingChange.ts) — a coarse-mip signal that fires on coherent regional luma
// changes and cancels alias flicker. Where it fires, history is aged so the
// surface re-converges to its new shading instead of ghosting the old.
const SHADING_AGE : f32 = 0.75;        // max fraction of accumulation dropped on a full change

// Lanczos2 kernel (the same window FSR2 uses for its upsample taps).
fn lanczos2(x : f32) -> f32 {
    let ax = abs(x);
    if (ax < 1.0e-4) { return 1.0; }
    if (ax >= 2.0) { return 0.0; }
    let px = PI * ax;
    return 2.0 * sin(px) * sin(px * 0.5) / (px * px);
}

// Catmull-Rom history sampling via 5 bilinear fetches (Jimenez SIGGRAPH'16).
// Bicubic keeps reprojected history crisp where bilinear would smear it.
fn sampleHistoryCatmullRom(uv : vec2f) -> vec4f {
    let samplePos = uv * C.displaySize;
    let texPos1 = floor(samplePos - 0.5) + 0.5;
    let f = samplePos - texPos1;

    let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
    let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
    let w3 = f * f * (-0.5 + 0.5 * f);
    let w12 = w1 + w2;
    let offset12 = w2 / w12;

    let texPos0 = (texPos1 - 1.0) * C.displaySizeInv;
    let texPos3 = (texPos1 + 2.0) * C.displaySizeInv;
    let texPos12 = (texPos1 + offset12) * C.displaySizeInv;

    var result =
        textureSampleLevel(historyIn, linearSampler, vec2f(texPos0.x, texPos12.y), 0.0) * (w0.x * w12.y) +
        textureSampleLevel(historyIn, linearSampler, vec2f(texPos12.x, texPos0.y), 0.0) * (w12.x * w0.y) +
        textureSampleLevel(historyIn, linearSampler, texPos12, 0.0) * (w12.x * w12.y) +
        textureSampleLevel(historyIn, linearSampler, vec2f(texPos3.x, texPos12.y), 0.0) * (w3.x * w12.y) +
        textureSampleLevel(historyIn, linearSampler, vec2f(texPos12.x, texPos3.y), 0.0) * (w12.x * w3.y);
    // Corner taps are dropped, so renormalize by the weight actually used.
    let wSum = w0.x * w12.y + w12.x * w0.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
    result = result / wSum;
    return max(result, vec4f(0.0));
}

// Clips a color toward the AABB center (Playdead's variance clipping) —
// gentler than a hard clamp, no hue snapping at box corners.
// The epsilon sits on the extents too (Playdead's form): an axis with zero
// extent AND zero offset must not constrain the clip. Without it a perfectly
// achromatic 3×3 (Co/Cg variance exactly 0 — black backgrounds, empty canvas,
// greyscale content) gave t = 0/1e-6 = 0 on the chroma axes, snapping history
// to the box mean every frame however wide the luma box was: no accumulation
// at all there, just the current frame's 3×3 average (issue #51).
fn clipToAABB(center : vec3f, extents : vec3f, color : vec3f) -> vec3f {
    let dir = color - center;
    let scale = (extents + 1.0e-6) / max(abs(dir), vec3f(1.0e-6));
    let t = min(1.0, min(scale.x, min(scale.y, scale.z)));
    return center + dir * t;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.displaySize)) { return; }

    let uv = (vec2f(gid.xy) + 0.5) * C.displaySizeInv;
    let renderCoord = clamp(vec2i(uv * C.renderSize), vec2i(0), vec2i(C.renderSize) - 1);
    let motion = textureLoad(dilatedMotion, renderCoord, 0).xy;
    let disocclusion = textureLoad(masks, renderCoord, 0).r;
    // Pre-exposure for this frame (auto or manual) — divided back out at output.
    // .b carries the app's host pre-exposure (1.0 when none is supplied).
    let frameInfo = textureLoad(exposureTex, vec2i(0), 0);
    let exposure = max(frameInfo.r, 1.0e-4);
    // Reactive mask: pixels the caller flags (particles, transparents) should
    // lean on the current frame instead of ghosting through history.
    var reactivity = 0.0;
    if (hasFlag(FLAG_REACTIVE)) {
        let rdim = vec2i(textureDimensions(reactiveMask));
        reactivity = clamp(textureLoad(reactiveMask, clamp(renderCoord, vec2i(0), rdim - 1), 0).r, 0.0, 1.0);
    }

    //* Current Frame Upsample (jitter-aware Lanczos2)
    // srcPos is the display pixel in render texel-index space, shifted by
    // the jitter so distances are measured to where samples actually landed.
    let srcPos = uv * C.renderSize - 0.5 - C.jitter;
    let baseTexel = vec2i(round(srcPos));
    let maxCoord = vec2i(C.renderSize) - 1;

    var colorSum = vec3f(0.0);
    var alphaSum = 0.0;
    var weightSum = 0.0;
    var m1 = vec3f(0.0); // YCoCg first moment
    var m2 = vec3f(0.0); // YCoCg second moment
    var boxMin = vec3f(1.0e5);
    var boxMax = vec3f(-1.0e5);
    var alphaMin = 1.0e5;
    var alphaMax = -1.0e5;

    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let coord = clamp(baseTexel + vec2i(x, y), vec2i(0), maxCoord);
            let d = srcPos - vec2f(coord);
            let w = lanczos2(d.x) * lanczos2(d.y);
            let src = textureLoad(inputColor, coord, 0);
            let c = tonemapInvertible(src.rgb * exposure);
            colorSum += c * w;
            // Alpha takes the same weights but none of the conditioning — it is
            // already bounded, and tonemapping a coverage value is meaningless.
            alphaSum += src.a * w;
            weightSum += w;

            let ycc = rgbToYCoCg(c);
            m1 += ycc;
            m2 += ycc * ycc;
            boxMin = min(boxMin, ycc);
            boxMax = max(boxMax, ycc);
            alphaMin = min(alphaMin, src.a);
            alphaMax = max(alphaMax, src.a);
        }
    }

    // Lanczos lobes go negative — dering by clamping into the local box.
    var current = yCoCgToRgb(clamp(
        rgbToYCoCg(colorSum / max(weightSum, 1.0e-4)),
        boxMin, boxMax,
    ));
    let currentAlpha = clamp(alphaSum / max(weightSum, 1.0e-4), alphaMin, alphaMax);

    // Confidence in the current sample: 1 when a jittered sample landed on
    // this display pixel, lower when we're interpolating between samples.
    let sampleDist = length(srcPos - vec2f(baseTexel));
    let confidence = clamp(1.0 - sampleDist, 0.25, 1.0);

    //* History Reprojection
    let prevUV = uv - motion;
    let offscreen = any(prevUV < vec2f(0.0)) || any(prevUV > vec2f(1.0));

    if (hasFlag(FLAG_RESET) || offscreen) {
        textureStore(historyOut, gid.xy, vec4f(current, 1.0 / C.maxAccumulation));
        textureStore(locksOut, gid.xy, vec4f(0.0, 0.0, 0.0, currentAlpha));
        return;
    }

    var history = sampleHistoryCatmullRom(prevUV);

    //* Host Pre-Exposure Delta (FSR3's DeltaPreExposure)
    // If the app changed the pre-exposure baked into its render since last
    // frame, the reprojected history is in the old brightness domain and would
    // read as a full-screen shading change — ratio-correct it in linear space.
    // Without a preExposureTexture input both texels publish 1.0 and this is
    // skipped, leaving the pass bit-identical. Conditioning exposure is
    // deliberately not corrected here: it adapts smoothly by design.
    let hostPrev = textureLoad(exposurePrevTex, vec2i(0), 0).b;
    var hostRatio = 1.0;
    if (hostPrev > 1.0e-4 && frameInfo.b > 1.0e-4) { hostRatio = frameInfo.b / hostPrev; }
    if (abs(hostRatio - 1.0) > 1.0e-3) {
        history = vec4f(tonemapInvertible(tonemapInvert(history.rgb) * hostRatio), history.a);
    }

    var sampleCount = history.a * C.maxAccumulation;

    //* Neighborhood Statistics (YCoCg)
    let mean = m1 / 9.0;
    let variance = max(m2 / 9.0 - mean * mean, vec3f(0.0));
    let curY = rgbToYCoCg(current).x;
    let contrast = boxMax.x - boxMin.x;

    //* Shading Change (from the signed-difference pyramid pass)
    // Half-render-resolution response in [0,1]; a zero dummy is bound when the
    // detector is disabled.
    var shadingChange = 0.0;
    if (hasFlag(FLAG_SHADING_CHANGE)) {
        let scDim = vec2i(textureDimensions(shadingChangeTex));
        let scCoord = clamp(renderCoord / 2, vec2i(0), scDim - 1);
        shadingChange = clamp(textureLoad(shadingChangeTex, scCoord, 0).r, 0.0, 1.0);
    }

    //* Luminance-Stability Lock
    // Detect a thin feature (a luminance outlier vs the neighborhood) that is
    // temporally stable, and grow a lock on it; the lock then shields the
    // feature from rectification below. Locks reproject through motion just
    // like the color history.
    //
    // The fetch is hoisted out of the branch because the alpha history shares
    // it (locks .a); with locks on — the default — that costs nothing new.
    let lockPrev = textureSampleLevel(locksIn, linearSampler, prevUV, 0.0);
    var lockLife = 0.0;
    var lockedLuma = curY;
    if (hasFlag(FLAG_LOCKS)) {
        // Thin feature = a luminance outlier vs its neighborhood with real
        // local contrast. Creation does NOT require frame-to-frame stability
        // (thin features alias under motion); instability is what breaks it.
        let peakiness = abs(curY - mean.x) / max(sqrt(variance.x), 1.0e-3);
        let featureStrength =
            smoothstep(LOCK_PEAK_LO, LOCK_PEAK_HI, peakiness) *
            smoothstep(LOCK_CONTRAST_LO, LOCK_CONTRAST_HI, contrast);

        lockedLuma = select(lockPrev.g, curY, lockPrev.r < 0.05);
        // Grow the lock while a feature is present, decay it otherwise.
        lockLife = lockPrev.r + select(-LOCK_DECAY, LOCK_GROW * featureStrength, featureStrength > 0.1);
        // Break on disocclusion or a shading change measured against the lock's
        // OWN tracked luma — not the neighborhood-mean detector, which on a thin
        // bright feature always disagrees with the (background-dominated) mean
        // and would break every lock. The mean-based detector only ages
        // non-locked history below.
        let lockShading = smoothstep(max(contrast, 1.0e-3), max(contrast, 1.0e-3) * 2.0, abs(curY - lockedLuma));
        lockLife = clamp(lockLife * (1.0 - disocclusion) * (1.0 - lockShading), 0.0, 1.0);
        // Reactive pixels (particles/transparents) are not stable thin features
        // to protect — don't let them form locks.
        lockLife = lockLife * (1.0 - reactivity);
    }

    //* History Rectification
    // Variance AABB of the current neighborhood in YCoCg; clip history into
    // it so shading changes cannot ghost. A lock widens the box so a protected
    // thin feature keeps its accumulated value instead of being pulled toward
    // the (darker/brighter) neighborhood mean.
    let motionTexels = length(motion * C.renderSize);
    let stillRelax = STILL_CLAMP_RELAX *
        (1.0 - smoothstep(STILL_MOTION_LO, STILL_MOTION_HI, motionTexels)) *
        clamp(sampleCount / C.maxAccumulation, 0.0, 1.0) *
        (1.0 - disocclusion) * (1.0 - shadingChange) * (1.0 - reactivity);
    let extents = sqrt(variance) * CLIP_GAMMA *
        (1.0 + lockLife * LOCK_CLAMP_RELAX + stillRelax);
    let historyYcc = rgbToYCoCg(history.rgb);
    let clippedYcc = clipToAABB(mean, extents, historyYcc);
    let rectifiedHistory = yCoCgToRgb(clippedYcc);

    // Disocclusion discards history outright. Deliberately NO aging by clip
    // magnitude (an earlier form aged by clipAmount): the neighborhood box is
    // built from the current jitter phase's taps, so at any contrasty edge the
    // CONVERGED history sits outside some phases' boxes and a clip-driven age
    // makes convergence unreachable — sample count saturates at a low
    // equilibrium and the still-scene output shimmers forever (consumer
    // report 3's rolling accumulation age). Stale shading is already handled
    // by the clip itself plus the shading-change detector's SHADING_AGE path;
    // this matches FSR2, which never ages history on rectification strength.
    sampleCount *= (1.0 - disocclusion);
    // A detected shading change ages history so the new shading converges fast;
    // a lock protects its thin feature from this (aliasing there is not a change).
    sampleCount *= (1.0 - SHADING_AGE * shadingChange * (1.0 - lockLife));
    // Reactive pixels keep almost no history so fast transparent motion doesn't
    // smear a trail behind it.
    sampleCount *= (1.0 - REACTIVE_STRENGTH * reactivity);

    //* Blend — locked features lean on the accumulated history so sub-pixel
    //* detail persists under motion instead of dimming.
    let newCount = min(sampleCount + 1.0, C.maxAccumulation);
    let baseAlpha = clamp(confidence / newCount, 1.0 / C.maxAccumulation, 1.0);
    var alpha = max(baseAlpha * (1.0 - LOCK_HISTORY_BOOST * lockLife), 1.0 / (C.maxAccumulation * 2.0));
    // Snap reactive pixels toward the current frame regardless of accumulation.
    alpha = mix(alpha, 1.0, REACTIVE_STRENGTH * reactivity);
    let result = mix(rectifiedHistory, current, alpha);

    //* Alpha Resolve
    // Alpha gets the color blend weight, so a coverage edge converges on the
    // same schedule as the color it belongs to. Its rectification is the local
    // 3x3 alpha range rather than a variance AABB: at a coverage edge the
    // jittered taps span the whole 0..1 range, so history passes untouched and
    // accumulates; on a flat region the range collapses and stale alpha cannot
    // ghost.
    // Still-scene relax, as for color: a feature thinner than a render texel
    // leaves some jitter phases with an all-0 (or all-1) 3x3, which would
    // re-snap the converged coverage every cycle. Where the color box is
    // widened because rectification has nothing legitimate to catch (still,
    // converged, no disocclusion / shading change / reactivity), the alpha
    // history passes unclamped; any of those signals restores the clamp.
    // The max() keeps this defined when the relax is tuned to 0 (stillRelax
    // is then 0 too, so the clamp stays hard); for any positive constant it
    // folds to the constant itself.
    let alphaRelax = stillRelax / max(STILL_CLAMP_RELAX, 1.0e-6);
    let rectifiedAlpha = mix(clamp(lockPrev.a, alphaMin, alphaMax), lockPrev.a, alphaRelax);
    let resultAlpha = clamp(mix(rectifiedAlpha, currentAlpha, alpha), 0.0, 1.0);

    textureStore(historyOut, gid.xy, vec4f(result, newCount / C.maxAccumulation));
    // b = shading-change factor (for the debug view); a = resolved alpha.
    textureStore(locksOut, gid.xy, vec4f(lockLife, lockedLuma, shadingChange, resultAlpha));
}
`
), et = x(
  v,
  te,
  /* wgsl */
  `
@group(0) @binding(1) var inputColor : texture_2d<f32>;
@group(0) @binding(2) var linearSampler : sampler;
@group(0) @binding(3) var exposureTex : texture_2d<f32>;
@group(0) @binding(4) var outputColor : texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var alphaSource : texture_2d<f32>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.displaySize)) { return; }

    let uv = (vec2f(gid.xy) + 0.5) * C.displaySizeInv;
    var c = textureSampleLevel(inputColor, linearSampler, uv, 0.0).rgb;

    if (hasFlag(FLAG_INPUT_REINHARD)) {
        // Undo the pre-exposure the accumulate pass baked in before tonemapping.
        let exposure = max(textureLoad(exposureTex, vec2i(0), 0).r, 1.0e-4);
        c = tonemapInvert(c) / exposure;
    }

    let a = textureSampleLevel(alphaSource, linearSampler, uv, 0.0).a;
    textureStore(outputColor, gid.xy, vec4f(c, a));
}
`
), tt = x(
  v,
  O,
  /* wgsl */
  `
@group(0) @binding(1) var dilatedMotion : texture_2d<f32>;
@group(0) @binding(2) var masks : texture_2d<f32>;
@group(0) @binding(3) var dilatedDepth : texture_2d<f32>;
@group(0) @binding(4) var historyIn : texture_2d<f32>;
@group(0) @binding(5) var locksIn : texture_2d<f32>;
@group(0) @binding(6) var exposureTex : texture_2d<f32>;
@group(0) @binding(7) var inputColor : texture_2d<f32>;
@group(0) @binding(8) var reactiveMask : texture_2d<f32>;
@group(0) @binding(9) var outputColor : texture_storage_2d<rgba16float, write>;

// Simple HSV-ish direction coloring for motion vectors.
fn motionToColor(m : vec2f) -> vec3f {
    // sqrt response so slow sub-pixel motion is still visible without the
    // fast-motion end saturating instantly (linear scaling reads as "black").
    let mag = clamp(sqrt(length(m) * 8.0), 0.0, 1.0);
    let dir = normalize(select(m, vec2f(1.0, 0.0), length(m) < 1.0e-6));
    return vec3f(0.5 + 0.5 * dir.x * mag, 0.5 + 0.5 * dir.y * mag, mag);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.displaySize)) { return; }

    let uv = (vec2f(gid.xy) + 0.5) * C.displaySizeInv;
    let renderCoord = clamp(vec2i(uv * C.renderSize), vec2i(0), vec2i(C.renderSize) - 1);

    var c = vec3f(0.0);
    switch (C.debugMode) {
        case 1u: { // Motion vectors
            c = motionToColor(textureLoad(dilatedMotion, renderCoord, 0).xy);
        }
        case 2u: { // Disocclusion mask
            c = vec3f(textureLoad(masks, renderCoord, 0).r);
        }
        case 3u: { // Linear depth, log-scaled into visible range
            let d = textureLoad(dilatedDepth, renderCoord, 0).r;
            c = vec3f(clamp(log2(1.0 + d) / 8.0, 0.0, 1.0));
        }
        case 4u: { // Accumulation age
            c = vec3f(textureLoad(historyIn, vec2i(gid.xy), 0).a);
        }
        case 5u: { // Luminance-stability locks (r = lifetime)
            c = vec3f(textureLoad(locksIn, vec2i(gid.xy), 0).r);
        }
        case 6u: { // Auto-exposed scene luminance — should read near mid-grey
            let exposure = textureLoad(exposureTex, vec2i(0), 0).r;
            let l = luma(textureLoad(inputColor, renderCoord, 0).rgb) * exposure;
            c = vec3f(clamp(l, 0.0, 1.0));
        }
        case 7u: { // Shading-change factor (packed into locks.b by accumulate)
            c = vec3f(textureLoad(locksIn, vec2i(gid.xy), 0).b);
        }
        case 8u: { // Reactive mask
            let rdim = vec2i(textureDimensions(reactiveMask));
            c = vec3f(textureLoad(reactiveMask, clamp(renderCoord, vec2i(0), rdim - 1), 0).r);
        }
        default: {}
    }

    textureStore(outputColor, gid.xy, vec4f(c, 1.0));
}
`
), it = x(
  v,
  /* wgsl */
  `
@group(0) @binding(1) var inputColor : texture_2d<f32>;
@group(0) @binding(2) var outputColor : texture_storage_2d<rgba16float, write>;

// Loads a render-resolution texel in the caller's color domain, alpha included.
fn easuLoad(p : vec2i) -> vec4f {
    let clamped = clamp(p, vec2i(0), vec2i(C.renderSize) - 1);
    return textureLoad(inputColor, clamped, 0);
}

// EASU operates on a green-weighted luma: L = 0.5*R + G + 0.5*B.
fn easuLuma(c : vec4f) -> f32 {
    return 0.5 * c.r + c.g + 0.5 * c.b;
}

// Gradient analysis for one of the 4 nearest texels ('c' center of a +
// pattern: a above, b left, d right, e below). Accumulates the bilinearly
// weighted edge direction and edge strength (FsrEasuSetF).
fn easuSet(
    dir : ptr<function, vec2f>, len : ptr<function, f32>,
    w : f32,
    lA : f32, lB : f32, lC : f32, lD : f32, lE : f32,
) {
    //* Horizontal Gradient
    let dc = lD - lC;
    let cb = lC - lB;
    var lenX = max(abs(dc), abs(cb));
    lenX = 1.0 / max(lenX, 1.0e-5);
    let dirX = lD - lB;
    (*dir).x += dirX * w;
    lenX = clamp(abs(dirX) * lenX, 0.0, 1.0);
    lenX *= lenX;
    *len += lenX * w;

    //* Vertical Gradient
    let ec = lE - lC;
    let ca = lC - lA;
    var lenY = max(abs(ec), abs(ca));
    lenY = 1.0 / max(lenY, 1.0e-5);
    let dirY = lE - lA;
    (*dir).y += dirY * w;
    lenY = clamp(abs(dirY) * lenY, 0.0, 1.0);
    lenY *= lenY;
    *len += lenY * w;
}

// One kernel tap: rotate the offset into edge space, apply anisotropy, then
// evaluate the polynomial Lanczos2 approximation (FsrEasuTapF).
fn easuTap(
    aC : ptr<function, vec4f>, aW : ptr<function, f32>,
    off : vec2f, dir : vec2f, len : vec2f, lob : f32, clp : f32, c : vec4f,
) {
    var v = vec2f(
        off.x * dir.x + off.y * dir.y,
        off.x * (-dir.y) + off.y * dir.x,
    );
    v *= len;
    var d2 = dot(v, v);
    d2 = min(d2, clp);
    // (25/16 * (2/5 x² - 1)² - 9/16) * (lob x² - 1)²  — base * window
    var wB = (2.0 / 5.0) * d2 - 1.0;
    var wA = lob * d2 - 1.0;
    wB *= wB;
    wA *= wA;
    wB = (25.0 / 16.0) * wB - (25.0 / 16.0 - 1.0);
    let w = wB * wA;
    *aC += c * w;
    *aW += w;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.displaySize)) { return; }

    //* Source Position
    // Map the output pixel into render-texture space and split into the
    // integer base + sub-texel offset used for kernel/gradient weights.
    var pp = (vec2f(gid.xy) + 0.5) * C.renderSize * C.displaySizeInv - 0.5;
    let fp = floor(pp);
    pp -= fp;
    let ip = vec2i(fp);

    //* 12-Tap Footprint
    //    b c
    //  e f g h
    //  i j k l
    //    n o
    let cB = easuLoad(ip + vec2i(0, -1));
    let cC = easuLoad(ip + vec2i(1, -1));
    let cE = easuLoad(ip + vec2i(-1, 0));
    let cF = easuLoad(ip + vec2i(0, 0));
    let cG = easuLoad(ip + vec2i(1, 0));
    let cH = easuLoad(ip + vec2i(2, 0));
    let cI = easuLoad(ip + vec2i(-1, 1));
    let cJ = easuLoad(ip + vec2i(0, 1));
    let cK = easuLoad(ip + vec2i(1, 1));
    let cL = easuLoad(ip + vec2i(2, 1));
    let cN = easuLoad(ip + vec2i(0, 2));
    let cO = easuLoad(ip + vec2i(1, 2));

    let lB = easuLuma(cB); let lC = easuLuma(cC);
    let lE = easuLuma(cE); let lF = easuLuma(cF);
    let lG = easuLuma(cG); let lH = easuLuma(cH);
    let lI = easuLuma(cI); let lJ = easuLuma(cJ);
    let lK = easuLuma(cK); let lL = easuLuma(cL);
    let lN = easuLuma(cN); let lO = easuLuma(cO);

    //* Edge Analysis
    // Bilinear blend of the gradient analysis at the 4 nearest texels
    // (f, g, j, k), weighted by the sub-texel position.
    var dir = vec2f(0.0);
    var len = 0.0;
    easuSet(&dir, &len, (1.0 - pp.x) * (1.0 - pp.y), lB, lE, lF, lG, lJ);
    easuSet(&dir, &len, pp.x * (1.0 - pp.y), lC, lF, lG, lH, lK);
    easuSet(&dir, &len, (1.0 - pp.x) * pp.y, lF, lI, lJ, lK, lN);
    easuSet(&dir, &len, pp.x * pp.y, lG, lJ, lK, lL, lO);

    //* Kernel Shaping
    // Normalize the direction; degenerate (flat) regions fall back to axis
    // aligned with zero edge strength.
    let dir2 = dir * dir;
    var dirR = dir2.x + dir2.y;
    let zro = dirR < (1.0 / 32768.0);
    dirR = inverseSqrt(max(dirR, 1.0e-12));
    dirR = select(dirR, 1.0, zro);
    dir.x = select(dir.x, 1.0, zro);
    dir *= dirR;
    // Edge strength from {0..2} to {0..1}, shaped with a square.
    len = len * 0.5;
    len *= len;
    // Stretch the kernel along the edge: 1.0 axis-aligned up to sqrt(2)
    // on diagonals, and contract it across the edge.
    let stretch = (dir.x * dir.x + dir.y * dir.y) / max(abs(dir.x), abs(dir.y));
    let len2 = vec2f(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
    // Negative lobe strength and window clipping point.
    let lob = 0.5 + ((1.0 / 4.0 - 0.04) - 0.5) * len;
    let clp = 1.0 / lob;

    //* Accumulation
    // Dering clamp uses the 4 nearest texels only.
    let min4 = min(min(cF, cG), min(cJ, cK));
    let max4 = max(max(cF, cG), max(cJ, cK));
    var aC = vec4f(0.0);
    var aW = 0.0;
    easuTap(&aC, &aW, vec2f(0.0, -1.0) - pp, dir, len2, lob, clp, cB);
    easuTap(&aC, &aW, vec2f(1.0, -1.0) - pp, dir, len2, lob, clp, cC);
    easuTap(&aC, &aW, vec2f(-1.0, 0.0) - pp, dir, len2, lob, clp, cE);
    easuTap(&aC, &aW, vec2f(0.0, 0.0) - pp, dir, len2, lob, clp, cF);
    easuTap(&aC, &aW, vec2f(1.0, 0.0) - pp, dir, len2, lob, clp, cG);
    easuTap(&aC, &aW, vec2f(2.0, 0.0) - pp, dir, len2, lob, clp, cH);
    easuTap(&aC, &aW, vec2f(-1.0, 1.0) - pp, dir, len2, lob, clp, cI);
    easuTap(&aC, &aW, vec2f(0.0, 1.0) - pp, dir, len2, lob, clp, cJ);
    easuTap(&aC, &aW, vec2f(1.0, 1.0) - pp, dir, len2, lob, clp, cK);
    easuTap(&aC, &aW, vec2f(2.0, 1.0) - pp, dir, len2, lob, clp, cL);
    easuTap(&aC, &aW, vec2f(0.0, 2.0) - pp, dir, len2, lob, clp, cN);
    easuTap(&aC, &aW, vec2f(1.0, 2.0) - pp, dir, len2, lob, clp, cO);

    let pix = min(max4, max(min4, aC / aW));
    textureStore(outputColor, gid.xy, pix);
}
`
), rt = x(
  v,
  /* wgsl */
  `
@group(0) @binding(1) var opaqueColor : texture_2d<f32>;
@group(0) @binding(2) var finalColor : texture_2d<f32>;
@group(0) @binding(3) var reactiveOut : texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var incomingReactive : texture_2d<f32>;

// Below this per-channel difference the pixel is treated as unchanged (opaque);
// above it, scaled up to a cap so a faint transparent still reacts meaningfully.
const REACTIVE_THRESHOLD : f32 = 0.04;
const REACTIVE_SCALE : f32 = 2.0;
const REACTIVE_MAX : f32 = 0.9;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.renderSize)) { return; }
    let p = vec2i(gid.xy);
    let o = textureLoad(opaqueColor, p, 0).rgb;
    let f = textureLoad(finalColor, p, 0).rgb;
    let d = abs(f - o);
    let diff = max(d.r, max(d.g, d.b));
    let generated = clamp((diff - REACTIVE_THRESHOLD) * REACTIVE_SCALE, 0.0, REACTIVE_MAX);
    // Merge, don't overwrite: the strongest reactivity claim wins. The dummy
    // is 1×1 — clamp the load so any render-res incoming mask reads per-texel
    // while the dummy reads its lone zero everywhere.
    let incomingSize = vec2i(textureDimensions(incomingReactive));
    let incoming = textureLoad(incomingReactive, min(p, incomingSize - 1), 0).r;
    let reactive = max(generated, clamp(incoming, 0.0, 1.0));
    textureStore(reactiveOut, p, vec4f(reactive, 0.0, 0.0, 1.0));
}
`
), st = x(
  // Exposure names the final reserved slot of the shared 96-byte layout.
  // Other passes keep it as padding; the writer always supplies 32 here.
  v.replace(
    "_pad            : u32,    // offset 92",
    "exposureTaps    : u32,    // offset 92 — fixed metering grid, uniform loop bound"
  ),
  O,
  /* wgsl */
  `
@group(0) @binding(1) var inputColor : texture_2d<f32>;
@group(0) @binding(2) var linearSampler : sampler;
@group(0) @binding(3) var prevExposure : texture_2d<f32>;
@group(0) @binding(4) var exposureOut : texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var externalExposure : texture_2d<f32>;
@group(0) @binding(6) var hostPreExposure : texture_2d<f32>;

// 32×32 = 1024 bilinear taps across the whole frame — a coarse but stable
// average for exposure (each tap already averages 4 texels).
const EXPOSURE_TAPS : u32 = 32u;
// Middle-grey target: the exposure maps average scene luma to this.
const EXPOSURE_KEY : f32 = 0.18;
// Clamp so a pitch-black or fully blown-out frame can't drive exposure to
// infinity/zero and destabilize the accumulation it is meant to steady.
const EXPOSURE_MIN : f32 = 0.02;
// The brightening cap is also the dark-scene highlight ceiling. History is
// stored in f16 as x/(1+x), x the pre-exposed color, and tonemapInvert clamps
// at 0.999: nothing resolves above 999 / exposure, and below that a stored
// value moves in relative steps of ~(1 + x)/2048. A mostly-black frame drives the
// log-average to its floor, so the old cap (80) put every highlight above
// ~12.5 linear on the ceiling and averaged sub-pixel ones to the same value
// whatever their brightness (issue #49). 8 (three stops) lifts the ceiling to
// ~125 and stays above every bench scene's metered target (2.4–6.8), so
// ordinary scenes are unchanged. Highlights can't key the exposure instead:
// the 32×32 taps miss small and sub-pixel lights. See bench/docs/NEXT-STEPS.md.
const EXPOSURE_MAX : f32 = 8.0;
// Eye-adaptation rate (per second) toward the target exposure.
const ADAPT_SPEED : f32 = 2.5;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.displaySize)) { return; }
    // Single-thread reduction — the other 63 lanes of the lone workgroup idle.
    if (any(gid.xy != vec2u(0u))) { return; }

    // Geometric mean of luminance (average in log space) resists a few bright
    // pixels dragging the whole exposure, matching FSR2's log-average.
    var logSum = 0.0;
    for (var y = 0u; y < C.exposureTaps; y = y + 1u) {
        for (var x = 0u; x < EXPOSURE_TAPS; x = x + 1u) {
            let uv = (vec2f(f32(x), f32(y)) + 0.5) / f32(EXPOSURE_TAPS);
            let c = textureSampleLevel(inputColor, linearSampler, uv, 0.0).rgb;
            logSum = logSum + log2(max(luma(c), 1.0e-4));
        }
    }
    // Meter host-invariantly (FSR2 divides pre-exposure out of every input
    // load): the app already metered what it baked in, so a host pre-exposure
    // step must not send auto-exposure re-adapting — that multi-frame
    // conditioning drift would desynchronize history from the current frame
    // and read as a full-screen shading change.
    let hostRaw = textureLoad(hostPreExposure, vec2i(0), 0).r;
    let host = select(1.0, hostRaw, hostRaw > 0.0);
    let avgLum = exp2(logSum / f32(EXPOSURE_TAPS * EXPOSURE_TAPS)) / host;

    let targetExposure = clamp(EXPOSURE_KEY / max(avgLum, 1.0e-4), EXPOSURE_MIN, EXPOSURE_MAX);

    // Ease toward the target for eye-adaptation; snap on reset so a stale value
    // doesn't slowly fade in after a camera cut / resize.
    let prev = textureLoad(prevExposure, vec2i(0), 0).r;
    var exposure = targetExposure;
    if (!hasFlag(FLAG_RESET) && prev > 0.0) {
        let rate = clamp(1.0 - exp2(-C.deltaTime * ADAPT_SPEED), 0.0, 1.0);
        exposure = prev + (targetExposure - prev) * rate;
    }

    // Manual override: when auto-exposure is off, publish the fixed setting so
    // downstream passes read exposure from one place regardless of mode.
    exposure = select(C.exposure, exposure, hasFlag(FLAG_AUTO_EXPOSURE));

    // App-supplied exposure wins over both: a pipeline that already computes
    // exposure (its own metering pass) feeds it here, and every downstream
    // pass keeps reading this one 1×1 value. That includes the shading-change
    // detector, which scales both frames by this conditioning exposure (.r).
    // avgLum (.g) stays our own measurement, but no shader reads it.
    let ext = textureLoad(externalExposure, vec2i(0), 0).r;
    exposure = select(exposure, ext, hasFlag(FLAG_EXTERNAL_EXPOSURE));

    // Host pre-exposure rides along in .b: 0 (the dummy) means "not supplied"
    // and publishes as 1.0 so the accumulate-side ratio correction is inert.
    textureStore(exposureOut, vec2i(0), vec4f(exposure, avgLum, host, 0.0));
}
`
);
function j(n, e = !1) {
  return x(
    v,
    te,
    /* wgsl */
    `
@group(0) @binding(1) var inputColor : texture_2d<f32>;
@group(0) @binding(2) var exposureTex : texture_2d<f32>;
@group(0) @binding(3) var outputColor : texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var alphaSource : texture_2d<f32>;

// Maximum sharpening lobe magnitude — set so a single tap cannot exceed the
// local contrast ring (0.25 - 1/16 in the reference).
const RCAS_LIMIT : f32 = 0.25 - (1.0 / 16.0);
${e ? (
      /* wgsl */
      `
// Loads a display-resolution texel as-is: conditioned tonemap-space history on
// the temporal path, the caller's linear domain on the spatial path (main
// conditions those taps itself).
fn rcasLoad(p : vec2i) -> vec3f {
    let clamped = clamp(p, vec2i(0), vec2i(C.displaySize) - 1);
    return textureLoad(inputColor, clamped, 0).rgb;
}`
    ) : (
      /* wgsl */
      `
// Loads a display-resolution texel in the caller's linear/HDR domain.
fn rcasLoad(p : vec2i) -> vec3f {
    let clamped = clamp(p, vec2i(0), vec2i(C.displaySize) - 1);
    let c = textureLoad(inputColor, clamped, 0).rgb;
    if (hasFlag(FLAG_INPUT_REINHARD)) {
        // Undo the pre-exposure the accumulate pass baked in before tonemapping.
        let exposure = max(textureLoad(exposureTex, vec2i(0), 0).r, 1.0e-4);
        return tonemapInvert(c) / exposure;
    }
    return c;
}`
    )}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.displaySize)) { return; }
    let sp = vec2i(gid.xy);

    //* Cross Neighborhood
    //   b
    // d e f
    //   h
${e ? (
      /* wgsl */
      `    let bIn = rcasLoad(sp + vec2i(0, -1));
    let dIn = rcasLoad(sp + vec2i(-1, 0));
    let eIn = rcasLoad(sp);
    let fIn = rcasLoad(sp + vec2i(1, 0));
    let hIn = rcasLoad(sp + vec2i(0, 1));
    // The limiter below assumes [0,1]. Accumulate history already arrives
    // conditioned; the spatial path's linear/HDR taps get the same invertible
    // tonemap here, so both paths sharpen in one bounded space. A uniform
    // branch, not select(), so the temporal path pays nothing for it.
    var b = bIn;
    var d = dIn;
    var e = eIn;
    var f = fIn;
    var h = hIn;
    if (!hasFlag(FLAG_INPUT_REINHARD)) {
        b = tonemapInvertible(bIn);
        d = tonemapInvertible(dIn);
        e = tonemapInvertible(eIn);
        f = tonemapInvertible(fIn);
        h = tonemapInvertible(hIn);
    }`
    ) : (
      /* wgsl */
      `    let b = rcasLoad(sp + vec2i(0, -1));
    let d = rcasLoad(sp + vec2i(-1, 0));
    let e = rcasLoad(sp);
    let f = rcasLoad(sp + vec2i(1, 0));
    let h = rcasLoad(sp + vec2i(0, 1));`
    )}
${n ? (
      /* wgsl */
      `
    // FSR's inexpensive luma is scaled by two; the scale cancels in ratios.
    let bL = 0.5 * b.r + b.g + 0.5 * b.b;
    let dL = 0.5 * d.r + d.g + 0.5 * d.b;
    let eL = 0.5 * e.r + e.g + 0.5 * e.b;
    let fL = 0.5 * f.r + f.g + 0.5 * f.b;
    let hL = 0.5 * h.r + h.g + 0.5 * h.b;
`
    ) : ""}

    //* Sharpening Lobe
    // Min/max ring per channel bounds how strong the negative lobe may be
    // before the output would exceed local contrast.
    let mn4 = min(min(b, d), min(f, h));
    let mx4 = max(max(b, d), max(f, h));
${n ? (
      /* wgsl */
      `
    let lowerLimiterMultiplier = clamp(
        eL / min(min(bL, dL), min(fL, hL)),
        0.0,
        1.0
    );
`
    ) : ""}
    let hitMin = mn4 / (4.0 * mx4)${n ? " * lowerLimiterMultiplier" : ""};
    let hitMax = (vec3f(1.0) - mx4) / (4.0 * mn4 - 4.0);
    let lobeRGB = max(-hitMin, hitMax);
    // C.sharpness 1 -> 0 attenuation stops (sharpest), 0 -> 2 stops.
    let peak = exp2(-2.0 * (1.0 - C.sharpness));
    var lobe = max(-RCAS_LIMIT, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * peak;

    //* Denoise (FSR1's FSR_RCAS_DENOISE)
    // A lone luma outlier vs its cross-neighborhood, normalized by the local
    // range, reads as noise; attenuate the lobe there (up to 50%) so RCAS
    // doesn't amplify grain from noisy inputs (e.g. reduced-res SSR/GI).
    if (hasFlag(FLAG_RCAS_DENOISE)) {
${n ? (
      /* wgsl */
      `
        let mn = min(min(min(bL, dL), eL), min(fL, hL));
        let mx = max(max(max(bL, dL), eL), max(fL, hL));
        var nz = 0.25 * (bL + dL + fL + hL) - eL;
        nz = clamp(abs(nz) / max(mx - mn, 1.0e-4), 0.0, 1.0);
        lobe *= 1.0 - 0.5 * nz;
`
    ) : (
      /* wgsl */
      `
        let mn = min(min(b.g, d.g), min(f.g, h.g));
        let mx = max(max(b.g, d.g), max(f.g, h.g));
        var nz = 0.25 * (b.g + d.g + f.g + h.g) - e.g;
        nz = clamp(abs(nz) / max(mx - mn, 1.0e-4), 0.0, 1.0);
        lobe *= 1.0 - 0.5 * nz;
`
    )}
    }

    //* Resolve
    let rcpL = 1.0 / (4.0 * lobe + 1.0);
${e ? (
      /* wgsl */
      `
    var pix = (lobe * b + lobe * d + lobe * h + lobe * f + e) * rcpL;
    // Both paths cap the inverted result at the same lobe applied in linear
    // space against the darkest ring tap:
    //   center + 4 * |lobe| * rcpL * (center - ring min).
    // The limiter keeps the result inside the conditioned range, but that
    // range ends at linear infinity: near 1 a conditioned step of 0.008
    // doubles the value. Uncapped, an isolated peak became a ~1000x firefly
    // (issue #32) and a converged 64 plateau corner read 127 at sharpness 1,
    // against 64-67 for linear RCAS (issue #50). With a non-negative ring min
    // the cap is at most center / (1 - 4 * RCAS_LIMIT * peak), linear RCAS's
    // own maximum gain, so it is never looser than the #32 gain cap it
    // replaces. A uniform ring makes it exactly linear RCAS's result for the
    // same lobe, and any brighter ring tap loosens it, so it binds on HDR
    // edges and isolated peaks and leaves ordinary edges bit-exact.
    if (hasFlag(FLAG_INPUT_REINHARD)) {
        // Undo the accumulate conditioning once on the sharpened result: invert
        // the tonemap, then divide out the baked-in pre-exposure. The ring
        // minimum is inverted once: the inversion is monotone, so the
        // per-channel min of the conditioned taps is at or below every
        // inverted ring tap.
        let exposure = max(textureLoad(exposureTex, vec2i(0), 0).r, 1.0e-4);
        let eLin = tonemapInvert(e);
        let mnLin = tonemapInvert(max(mn4, vec3f(0.0)));
        let ceiling = eLin - 4.0 * lobe * rcpL * max(eLin - mnLin, vec3f(0.0));
        pix = min(tonemapInvert(max(pix, vec3f(0.0))) / exposure, ceiling / exposure);
    } else {
        // Spatial: invert the tap conditioning once, anchored on the exact
        // linear center: an unsharpened pixel passes through bit-exact, and
        // values beyond tonemapInvert's clamp (linear ~1000) are not flattened
        // to it. This input has no pre-exposure bounding it, so isolated peaks
        // overshoot the conditioned range easily (a lone 0.5 on near-black
        // became 1303 at sharpness 1 in GPU probes). The linear taps are at
        // hand, so the cap needs no inversion.
        let mnIn = max(min(min(bIn, dIn), min(fIn, hIn)), vec3f(0.0));
        let ceiling = max(eIn, vec3f(0.0)) - 4.0 * lobe * rcpL * max(eIn - mnIn, vec3f(0.0));
        pix = clamp(
            eIn + tonemapInvert(max(pix, vec3f(0.0))) - tonemapInvert(e),
            vec3f(0.0),
            ceiling
        );
    }`
    ) : (
      /* wgsl */
      `
    let pix = (lobe * b + lobe * d + lobe * h + lobe * f + e) * rcpL;`
    )}

    textureStore(outputColor, gid.xy, vec4f(pix, textureLoad(alphaSource, sp, 0).a));
}
`
  );
}
function Te(n) {
  const e = j(!0);
  return n === "hoisted" ? e.replace(
    `fn rcasLoad(p : vec2i) -> vec3f {
    let clamped = clamp(p, vec2i(0), vec2i(C.displaySize) - 1);
    let c = textureLoad(inputColor, clamped, 0).rgb;
    if (hasFlag(FLAG_INPUT_REINHARD)) {
        // Undo the pre-exposure the accumulate pass baked in before tonemapping.
        let exposure = max(textureLoad(exposureTex, vec2i(0), 0).r, 1.0e-4);
        return tonemapInvert(c) / exposure;
    }
    return c;
}`,
    `fn rcasLoad(p : vec2i, rcpExposure : f32) -> vec3f {
    let clamped = clamp(p, vec2i(0), vec2i(C.displaySize) - 1);
    let c = textureLoad(inputColor, clamped, 0).rgb;
    if (hasFlag(FLAG_INPUT_REINHARD)) {
        return tonemapInvert(c) * rcpExposure;
    }
    return c;
}`
  ).replace(
    "    let sp = vec2i(gid.xy);",
    `    let sp = vec2i(gid.xy);
    // Undo the pre-exposure the accumulate pass baked in — once, not per tap.
    var rcpExposure = 1.0;
    if (hasFlag(FLAG_INPUT_REINHARD)) {
        rcpExposure = 1.0 / max(textureLoad(exposureTex, vec2i(0), 0).r, 1.0e-4);
    }`
  ).replace(
    /rcasLoad\(sp( \+ vec2i\(-?\d, -?\d\))?\)/g,
    (t) => t.replace(/\)$/, ", rcpExposure)")
  ) : e.replace(
    `fn rcasLoad(p : vec2i) -> vec3f {
    let clamped = clamp(p, vec2i(0), vec2i(C.displaySize) - 1);
    let c = textureLoad(inputColor, clamped, 0).rgb;
    if (hasFlag(FLAG_INPUT_REINHARD)) {
        // Undo the pre-exposure the accumulate pass baked in before tonemapping.
        let exposure = max(textureLoad(exposureTex, vec2i(0), 0).r, 1.0e-4);
        return tonemapInvert(c) / exposure;
    }
    return c;
}`,
    `fn rcasLoad(p : vec2i) -> vec3f {
    let clamped = clamp(p, vec2i(0), vec2i(C.displaySize) - 1);
    return textureLoad(inputColor, clamped, 0).rgb;
}`
  ).replace(
    `    let pix = (lobe * b + lobe * d + lobe * h + lobe * f + e) * rcpL;

    textureStore(outputColor, gid.xy, vec4f(pix, textureLoad(alphaSource, sp, 0).a));`,
    `    var pix = (lobe * b + lobe * d + lobe * h + lobe * f + e) * rcpL;
    if (hasFlag(FLAG_INPUT_REINHARD)) {
        // Undo the conditioning once on the sharpened result instead of per tap.
        let exposure = max(textureLoad(exposureTex, vec2i(0), 0).r, 1.0e-4);
        pix = tonemapInvert(max(pix, vec3f(0.0))) / exposure;
    }

    textureStore(outputColor, gid.xy, vec4f(pix, textureLoad(alphaSource, sp, 0).a));`
  );
}
j(!1);
j(!0);
const at = j(!0, !0);
Te("hoisted");
Te("tonemap-space");
const ot = x(
  v,
  Qe,
  /* wgsl */
  `
@group(0) @binding(1) var sceneDepth : texture_depth_2d;
@group(0) @binding(2) var sceneVelocity : texture_2d<f32>;
@group(0) @binding(3) var dilatedDepth : texture_storage_2d<r32float, write>;
@group(0) @binding(4) var dilatedMotion : texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var<storage, read_write> reconstructedDepth : array<atomic<u32>>;

// Bilinear taps lighter than this neither scatter nor vote (matches the
// reference; the depth clip uses the same floor so the footprints agree).
const DEPTH_TAP_WEIGHT_FLOOR : f32 = 6.1e-4;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.renderSize)) { return; }
    let center = vec2i(gid.xy);
    let maxCoord = vec2i(C.renderSize) - 1;

    //* Nearest Depth Search (dilate)
    // With a reversed depth buffer larger values are nearer; otherwise smaller.
    let reversed = hasFlag(FLAG_REVERSED_DEPTH);
    var bestDepth = textureLoad(sceneDepth, center, 0);
    var farthestDepth = bestDepth;
    var bestCoord = center;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            if (x == 0 && y == 0) { continue; }
            let p = clamp(center + vec2i(x, y), vec2i(0), maxCoord);
            let d = textureLoad(sceneDepth, p, 0);
            // Parenthesize the comparisons: WGSL otherwise parses the
            // '<' ... '>' as a template argument list and fails to compile.
            let nearer = select((d < bestDepth), (d > bestDepth), reversed);
            if (nearer) {
                bestDepth = d;
                bestCoord = p;
            }
            let farther = select((d > farthestDepth), (d < farthestDepth), reversed);
            if (farther) { farthestDepth = d; }
        }
    }

    let curDepth = linearizeDepth(bestDepth);
    // The neighborhood's own depth relief in view units — how much the local
    // surface slopes across one texel ring. Neighbors on a slope scatter into
    // overlapping footprints, so a tap can legitimately read a depth up to
    // this much nearer without being a different surface.
    let localRelief = max(linearizeDepth(farthestDepth) - curDepth, 0.0);
    let uvDelta = textureLoad(sceneVelocity, bestCoord, 0).xy * C.motionScale;
    textureStore(dilatedDepth, gid.xy, vec4f(curDepth, 0.0, 0.0, 0.0));
    textureStore(dilatedMotion, gid.xy, vec4f(uvDelta, localRelief, 0.0));

    //* Scatter — reconstructed previous depth
    // Motion-only previous position: the depth clip gathers the same
    // footprint, so any common offset (the jitter delta) cancels.
    let prevUV = (vec2f(gid.xy) + 0.5) * C.renderSizeInv - uvDelta;
    let samplePosition = prevUV * C.renderSize - 0.5;
    let base = vec2i(floor(samplePosition));
    let fraction = fract(samplePosition);
    let weights = vec4f(
        (1.0 - fraction.x) * (1.0 - fraction.y),
        fraction.x * (1.0 - fraction.y),
        (1.0 - fraction.x) * fraction.y,
        fraction.x * fraction.y
    );
    let offsets = array<vec2i, 4>(vec2i(0, 0), vec2i(1, 0), vec2i(0, 1), vec2i(1, 1));
    let encoded = bitcast<u32>(max(curDepth, 0.0));
    let width = i32(C.renderSize.x);
    for (var index = 0; index < 4; index++) {
        if (weights[index] <= DEPTH_TAP_WEIGHT_FLOOR) { continue; }
        let p = base + offsets[index];
        if (any(p < vec2i(0)) || any(p > maxCoord)) { continue; }
        atomicMin(&reconstructedDepth[u32(p.y * width + p.x)], encoded);
    }
}
`
), nt = x(
  v,
  /* wgsl */
  `
@group(0) @binding(1) var dilatedDepth : texture_2d<f32>;
@group(0) @binding(2) var dilatedMotion : texture_2d<f32>;
@group(0) @binding(3) var<storage, read> reconstructedDepth : array<u32>;
@group(0) @binding(4) var maskOutput : texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(5) var<storage, read_write> nextReconstructedDepth : array<u32>;

// AMD's separation tolerance (ffx_fsr2_depth_clip.h): the minimum view-depth
// gap that reads as a different surface scales with viewport resolution and
// scene depth, absorbing depth-buffer quantization without a scene-tuned guess.
const DEPTH_SEPARATION_CONSTANT : f32 = 1.37e-5;
const DEPTH_TAP_WEIGHT_FLOOR : f32 = 6.1e-4;
// +inf bits: an empty slot reads as farther than any surface.
const EMPTY_DEPTH : u32 = 0x7f800000u;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid : vec3u) {
    if (any(vec2f(gid.xy) >= C.renderSize)) { return; }
    let center = vec2i(gid.xy);
    let maxCoord = vec2i(C.renderSize) - 1;
    let width = i32(C.renderSize.x);
    // Ping-pong clear: one texel per slot, so every slot of the buffer the
    // next frame scatters into is emptied without a clear dispatch.
    nextReconstructedDepth[u32(center.y * width + center.x)] = EMPTY_DEPTH;

    let curDepth = textureLoad(dilatedDepth, center, 0).r;
    let motion = textureLoad(dilatedMotion, center, 0);
    let uvDelta = motion.xy;
    let localRelief = motion.z;

    let uv = (vec2f(gid.xy) + 0.5) * C.renderSizeInv;
    let prevUV = uv - uvDelta;
    if (any(prevUV < vec2f(0.0)) || any(prevUV > vec2f(1.0))) {
        textureStore(maskOutput, gid.xy, vec4f(1.0, 0.0, 0.0, 1.0));
        return;
    }
    let samplePosition = prevUV * C.renderSize - 0.5;
    let base = vec2i(floor(samplePosition));
    let fraction = fract(samplePosition);
    let offsets = array<vec2i, 4>(vec2i(0, 0), vec2i(1, 0), vec2i(0, 1), vec2i(1, 1));
    let weights = vec4f(
        (1.0 - fraction.x) * (1.0 - fraction.y),
        fraction.x * (1.0 - fraction.y),
        (1.0 - fraction.x) * fraction.y,
        fraction.x * fraction.y
    );
    let halfViewportWidth = length(C.renderSize * 0.5);
    var surfaceConfidence = 0.0;
    var sawValidTap = false;
    for (var index = 0; index < 4; index++) {
        let weight = weights[index];
        if (weight <= DEPTH_TAP_WEIGHT_FLOOR) { continue; }
        let p = clamp(base + offsets[index], vec2i(0), maxCoord);
        // This pixel scattered into its own footprint, so a tap reads its own
        // depth unless something nearer reprojects there too (empty slots
        // only occur at the clamped border and read as +inf).
        let tapDepth = bitcast<f32>(reconstructedDepth[u32(p.y * width + p.x)]);
        let difference = curDepth - tapDepth;
        // A tap at or behind the current surface: nothing in front — full
        // confidence. Taps in front witness an occluder that moved off this
        // point, with confidence falling as the separation exceeds tolerance.
        var tapConfidence = 1.0;
        if (difference > 0.0) {
            // Tolerance: the viewport/depth-scaled quantization term
            // (reference formulation), widened by the neighborhood's own
            // relief so a slope's per-texel depth change is not separation.
            let required = max(
                DEPTH_SEPARATION_CONSTANT * halfViewportWidth * max(curDepth, tapDepth),
                localRelief,
            );
            tapConfidence = clamp(required / max(difference, 1.0e-7), 0.0, 1.0);
        }
        // MAX vote, not a weighted mean: if ANY footprint tap recognizes the
        // current surface it is the same surface; a genuine disocclusion has
        // every tap covered by the occluder that moved away.
        surfaceConfidence = max(surfaceConfidence, tapConfidence);
        sawValidTap = true;
    }
    let disocclusion = select(0.0, clamp(1.0 - surfaceConfidence, 0.0, 1.0), sawValidTap);
    textureStore(maskOutput, gid.xy, vec4f(disocclusion, 0.0, 0.0, 1.0));
}
`
), lt = x(
  v,
  O,
  /* wgsl */
  `
@group(0) @binding(1) var inputColor : texture_2d<f32>;
@group(0) @binding(2) var lumaHistoryIn : texture_2d<f32>;
@group(0) @binding(3) var dilatedMotion : texture_2d<f32>;
@group(0) @binding(4) var exposureTex : texture_2d<f32>;
@group(0) @binding(5) var exposurePrevTex : texture_2d<f32>;
@group(0) @binding(6) var lumaHistoryOut : texture_storage_2d<r32float, write>;
@group(0) @binding(7) var shadingChangeOut : texture_storage_2d<r32float, write>;
@group(0) @binding(8) var masks : texture_2d<f32>;
@group(0) @binding(9) var blockMemoryIn : texture_2d<u32>;
@group(0) @binding(10) var blockMemoryOut : texture_storage_2d<rgba32uint, write>;

// Per-thread block state: x = current-luma sum, y = reprojected previous-luma
// sum, z = current-luma² sum, w = previous-luma² sum (each frame's own
// within-block spread, for the block's coefficient of variation).
// Luma is averaged BEFORE taking any ratio: per-texel relative differences are
// asymmetric (the darker side of any jitter/alias residue always yields the
// larger ratio), so their signed mean carries a coherent bias on
// high-frequency content — measured as a 0.07–0.10 still-scene floor.
var<workgroup> tileSums : array<vec4f, 64>;
// 1 where any texel of the thread's 2×2 moved, was disoccluded or reset: the
// block's memory describes other content and restarts.
var<workgroup> tileMoving : array<f32, 64>;

// Per-scale base noise floors for the relative difference of block means.
// Only the 4×4 and 8×8 scales contribute to the response — this is the
// "coarse mip" of the roadmap item: 2×2 means of a thin feature still swing
// under sub-pixel jitter no matter the floor (measured as per-block speckle on
// grid intersections and silhouettes), while a genuinely changing small
// feature still moves its containing 4×4 mean.
const SHADING_FLOOR_MID : f32 = 0.08;    // 4×4 render-texel means
const SHADING_FLOOR_COARSE : f32 = 0.04; // 8×8
// Adaptive part: jitter/alias flicker of a block mean scales with the block's
// own luma contrast, so the floor grows with its coefficient of variation.
// Flat regions (cv ≈ 0) stay maximally sensitive; a checkerboard block
// (cv ≈ 1) is inherently ambiguous and defers to the variance-clip path. A
// block whose luma sits in a few texels over black (sub-texel wires, issue
// #22) reads cv ≈ √(N/m − 1) for m lit texels of N — its whole mean can come
// and go with the jitter phase, and this term keeps it from firing.
const SHADING_FLOOR_CV : f32 = 0.35;

//* Block memory (NEXT-STEPS §14, measured on Q18).
// 8 means: 4 left a quarter of the Q18 false positives (0.52 % of the frame vs
// 0.12 %), because 4 consecutive jitter phases rarely span a block's full
// alias swing.
const SHADING_MEMORY_SLOTS : u32 = 8u;
// The range is trusted only when this frame's jump from the previous mean is
// at most this × the largest jump between stored means. Alias flicker repeats
// jumps of its own size; a ramp's are small, so a step right after one (Q9
// f180) is not hidden inside the ramp's range (without the gate it lost two
// thirds of its response). At 1.0 a sixth of the false positives come back on
// Q18 (0.75 % vs 0.12 %) — the newest of 8 jumps is the largest one time in 8.
const SHADING_MEMORY_JUMP_GAIN : f32 = 1.5;
// Render-px motion above which a block's stored means describe other content.
const SHADING_MEMORY_STILL_PX : f32 = 0.05;

// Sums this texel's current luma, the previous frame's luma reprojected to the
// same world position (jitter-delta compensated; the compared value is clamped
// into the bilinear footprint's tap range — see below), and both squared.
// Reset/offscreen texels contribute neutrally
// (prev = cur), and disoccluded texels are neutralized toward it — their
// previous luma belongs to another surface, and disocclusion already discards
// that history downstream.
fn lumaPair(
    coord : vec2i,
    currentLuma : f32,
    hostRatio : f32,
    conditioning : f32,
    motion : vec2f,
    disocclusion : f32,
) -> vec4f {
    let currentSq = currentLuma * currentLuma;
    let neutral = vec4f(currentLuma, currentLuma, currentSq, currentSq);
    if (hasFlag(FLAG_RESET)) { return neutral; }
    let uv = (vec2f(coord) + 0.5) * C.renderSizeInv;
    // Off-screen tested on the motion-only reprojection, as in reconstruct.ts:
    // the jitter shift alone must not push border texels out of detection.
    let motionUv = uv - motion;
    if (any(motionUv < vec2f(0.0)) || any(motionUv > vec2f(1.0))) {
        return neutral;
    }
    // Texel i samples the scene at i + jitter, so the previous frame's
    // equivalent position shifts by the jitter delta.
    let previousUv = motionUv + (C.jitter - C.jitterPrev) * C.renderSizeInv;
    let pos = previousUv * C.renderSize - 0.5;
    let base = floor(pos);
    let maxCoord = vec2i(C.renderSize) - 1;
    let p00 = clamp(vec2i(base), vec2i(0), maxCoord);
    let p11 = clamp(vec2i(base) + 1, vec2i(0), maxCoord);
    let l00 = textureLoad(lumaHistoryIn, p00, 0).r;
    let l10 = textureLoad(lumaHistoryIn, vec2i(p11.x, p00.y), 0).r;
    let l01 = textureLoad(lumaHistoryIn, vec2i(p00.x, p11.y), 0).r;
    let l11 = textureLoad(lumaHistoryIn, p11, 0).r;
    // Last frame never sampled this exact position — only the four texels
    // around it, under a different jitter. An aliased edge between them can
    // land on either side, so no interpolation recovers the true value; the
    // honest prior is the whole tap range. Comparing against the closest value
    // in it reads 0 wherever jitter alone explains the difference, while a
    // genuine change (current outside its neighbours' range) still registers.
    // Interpolating instead left a measured ~0.7% still-scene firing floor on
    // edges and ~2% under SSGI's rotating pattern (example 09); this reads 0%
    // and 0.06%, with light-step detection unchanged.
    let scale = hostRatio * conditioning;
    let tapMin = min(min(l00, l10), min(l01, l11)) * scale;
    let tapMax = max(max(l00, l10), max(l01, l11)) * scale;
    let previousLuma = mix(clamp(currentLuma, tapMin, tapMax), currentLuma, disocclusion);
    // The spread term keeps the interpolated value: it measures last frame's
    // own within-block contrast (issue #22's two-sided floor), which the
    // closest-value prior would collapse toward the current frame.
    let fraction = pos - base;
    let reprojected = mix(mix(l00, l10, fraction.x), mix(l01, l11, fraction.x), fraction.y) * scale;
    let previousSq = mix(reprojected * reprojected, currentSq, disocclusion);
    return vec4f(currentLuma, previousLuma, currentSq, previousSq);
}

// Relative distance of two non-negative values (1 − min/max); 0 for two blacks.
fn relativeDistance(a : f32, b : f32) -> f32 {
    let maximum = max(a, b);
    if (maximum <= 1.0e-8) { return 0.0; }
    return 1.0 - min(a, b) / maximum;
}

// Slot i of a block's memory: 8 f16 means, two per word, slot 0 the newest.
fn memorySlot(words : vec4u, index : u32) -> f32 {
    let pair = unpack2x16float(words[index / 2u]);
    return select(pair.x, pair.y, (index & 1u) == 1u);
}

// How far the block's current mean is from what its memory explains: the
// distance to the stored means' [min, max], or 1 (memory does not apply, the
// previous-frame comparison alone decides) when this frame's jump exceeds
// SHADING_MEMORY_JUMP_GAIN × the largest jump the memory holds. An all-zero
// memory (allocation, or the detector re-enabled) suppresses nothing on its
// first frame, since every jump from 0 is 1 and it holds none; memoryUpdate
// then restarts it rather than keeping its zeros.
fn memoryDistance(words : vec4u, current : f32) -> f32 {
    var lo = 3.0e38;
    var hi = -3.0e38;
    var flicker = 0.0;
    var newer = memorySlot(words, 0u);
    for (var i = 0u; i < SHADING_MEMORY_SLOTS; i++) {
        let value = memorySlot(words, i);
        lo = min(lo, value);
        hi = max(hi, value);
        flicker = max(flicker, relativeDistance(newer, value));
        newer = value;
    }
    if (relativeDistance(current, memorySlot(words, 0u)) > SHADING_MEMORY_JUMP_GAIN * flicker) {
        return 1.0;
    }
    return relativeDistance(current, clamp(current, lo, hi));
}

fn halfBits(value : f32) -> u32 {
    return pack2x16float(vec2f(min(value, 65000.0), 0.0)) & 0xffffu;
}

// Pushes the current mean into slot 0 — a 16-bit funnel shift across the four
// words drops the oldest — or restarts the memory from it. An all-zero memory
// is empty and restarts too: pushed instead, its zeros would stay in the range
// for 8 frames with a stored jump of 1 (m vs 0), so the jump gate never trips
// and any darkening inside [0, m] reads as no change (measured: Q18's light
// step fully hidden 2–4 frames after re-enabling the detector, NEXT-STEPS §14).
// For a genuinely black block a restart to zeros is the same memory.
fn memoryUpdate(words : vec4u, current : f32, restart : bool) -> vec4u {
    let bits = halfBits(current);
    if (restart || all(words == vec4u(0u))) {
        let both = bits | (bits << 16u);
        return vec4u(both, both, both, both);
    }
    return vec4u(
        (words.x << 16u) | bits,
        (words.y << 16u) | (words.x >> 16u),
        (words.z << 16u) | (words.y >> 16u),
        (words.w << 16u) | (words.z >> 16u),
    );
}

// Relative difference of two block means, gated by the scale's base floor
// plus the block's own contrast-scaled flicker allowance. The contrast is the
// within-frame spread of BOTH frames over their joint mean. Measuring it on
// the current frame alone made the gate one-sided: a thin bright feature that
// this jitter phase missed leaves a block with no spread (cv = 0, base floor
// only) against a previous frame that hit it, so the block fired at full
// strength exactly when its content vanished (issue #22, NEXT-STEPS §9 — the
// same artefact was most of the still-scene block speckle on Q1/Q12 and the
// motion false positives on Q4). The between-frame shift is deliberately left
// out of the spread, so a genuine change on a flat surface does not raise its
// own floor. The memory distance can only lower the difference.
fn scaleResponse(sums : vec4f, count : f32, floorBase : f32, memory : f32) -> f32 {
    let maximum = max(sums.x, sums.y);
    if (maximum <= 1.0e-5) { return 0.0; }
    let means = sums.xy / count;
    let variances = max(sums.zw / count - means * means, vec2f(0.0));
    let cv = sqrt(0.5 * (variances.x + variances.y)) / max(0.5 * (means.x + means.y), 1.0e-4);
    let floorValue = floorBase + SHADING_FLOOR_CV * cv;
    let relative = min(1.0 - min(sums.x, sums.y) / maximum, memory);
    return smoothstep(floorValue, floorValue * 3.0, relative);
}

@compute @workgroup_size(8, 8)
fn main(
    @builtin(global_invocation_id) gid : vec3u,
    @builtin(local_invocation_id) lid : vec3u,
    @builtin(local_invocation_index) lidx : u32,
) {
    // Hoisted once per invocation — the source-style candidate reloaded these
    // 1×1 texels inside every reduction tap, which dominated its cost.
    let frameInfo = textureLoad(exposureTex, vec2i(0), 0);
    let hostPrev = textureLoad(exposurePrevTex, vec2i(0), 0).b;
    let hostRatio = select(1.0, frameInfo.b / hostPrev, hostPrev > 1.0e-4 && frameInfo.b > 1.0e-4);
    let conditioning = max(frameInfo.r, 1.0e-4);
    // Block memory is kept free of both exposures, so it survives their changes.
    let memoryScale = 1.0 / (conditioning * select(1.0, frameInfo.b, frameInfo.b > 1.0e-4));

    //* Fine Sums + Luma History (2×2 render block per thread)
    let origin = vec2i(gid.xy) * 2;
    let maxCoord = vec2i(C.renderSize) - 1;
    var sums0 = vec4f(0.0);
    var moving = select(0.0, 1.0, hasFlag(FLAG_RESET));
    for (var y = 0; y < 2; y++) {
        for (var x = 0; x < 2; x++) {
            let coord = clamp(origin + vec2i(x, y), vec2i(0), maxCoord);
            // History stays in the caller's host domain; host + conditioning
            // are applied to both sides of the comparison only.
            let hostLuma = luma(textureLoad(inputColor, coord, 0).rgb);
            textureStore(lumaHistoryOut, origin + vec2i(x, y), vec4f(hostLuma, 0.0, 0.0, 0.0));
            let motion = textureLoad(dilatedMotion, coord, 0).xy;
            let disocclusion = clamp(textureLoad(masks, coord, 0).r, 0.0, 1.0);
            let still = length(motion * C.renderSize) < SHADING_MEMORY_STILL_PX && disocclusion < 0.5;
            moving = max(moving, select(1.0, 0.0, still));
            sums0 += lumaPair(coord, hostLuma * conditioning, hostRatio, conditioning, motion, disocclusion);
        }
    }
    tileSums[lidx] = sums0;
    tileMoving[lidx] = moving;
    workgroupBarrier();

    // Grid guards sit AFTER the barrier: every invocation must reach it
    // (uniform control flow), and out-of-range texture writes above are no-ops.
    if (any(vec2f(gid.xy) >= C.renderSize)) { return; }
    let outputSize = vec2u(textureDimensions(shadingChangeOut));
    if (any(gid.xy >= outputSize)) { return; }

    //* Coarse Sums (workgroup-local: 4×4 render per mid, 8×8 per coarse)
    let base1 = (lid.xy / 2u) * 2u;
    var sums1 = vec4f(0.0);
    var moving1 = 0.0;
    for (var y = 0u; y < 2u; y++) {
        for (var x = 0u; x < 2u; x++) {
            let index = (base1.y + y) * 8u + base1.x + x;
            sums1 += tileSums[index];
            moving1 = max(moving1, tileMoving[index]);
        }
    }

    let base2 = (lid.xy / 4u) * 4u;
    var sums2 = vec4f(0.0);
    var moving2 = 0.0;
    for (var y = 0u; y < 4u; y++) {
        for (var x = 0u; x < 4u; x++) {
            let index = (base2.y + y) * 8u + base2.x + x;
            sums2 += tileSums[index];
            moving2 = max(moving2, tileMoving[index]);
        }
    }

    //* Block Memory — every thread reads its blocks; one thread per block
    //* (the block's top-left) advances them. Ping-ponged, so no read races a write.
    let midRows = i32(ceil(C.renderSize.y / 4.0));
    let midCoord = vec2i(gid.xy / 2u);
    let coarseCoord = vec2i(gid.xy / 4u) + vec2i(0, midRows);
    let midWords = textureLoad(blockMemoryIn, midCoord, 0);
    let coarseWords = textureLoad(blockMemoryIn, coarseCoord, 0);
    let midMean = sums1.x / 16.0 * memoryScale;
    let coarseMean = sums2.x / 64.0 * memoryScale;
    let midMemory = select(memoryDistance(midWords, midMean), 1.0, moving1 > 0.5);
    let coarseMemory = select(memoryDistance(coarseWords, coarseMean), 1.0, moving2 > 0.5);
    if (all((lid.xy & vec2u(1u)) == vec2u(0u))) {
        textureStore(blockMemoryOut, midCoord, memoryUpdate(midWords, midMean, moving1 > 0.5));
    }
    if (all((lid.xy & vec2u(3u)) == vec2u(0u))) {
        textureStore(blockMemoryOut, coarseCoord, memoryUpdate(coarseWords, coarseMean, moving2 > 0.5));
    }

    //* Resolve — strongest floor-gated mean-ratio across the coarse scales.
    let response = max(
        scaleResponse(sums1, 16.0, SHADING_FLOOR_MID, midMemory),
        scaleResponse(sums2, 64.0, SHADING_FLOOR_COARSE, coarseMemory),
    );
    textureStore(shadingChangeOut, vec2i(gid.xy), vec4f(response, 0.0, 0.0, 1.0));
}
`
), ct = /* @__PURE__ */ new Map();
class z {
  constructor(e) {
    //* Public State
    /** Runtime tuning knobs — mutate freely between frames. */
    s(this, "settings", {
      sharpness: 0.8,
      rcasDenoise: !1,
      maxAccumulation: 24,
      exposure: 1,
      autoExposure: !0,
      lockThinFeatures: !0,
      detectShadingChanges: !0,
      debugView: T.None
    });
    /**
     * Jitter-free projection matrix for the current frame. Pass to the
     * scene velocity node (`velocity.setProjectionMatrix(...)`) — the
     * instance is stable, its contents update in `beginFrame`.
     */
    s(this, "unjitteredProjectionMatrix", new q());
    //* Internals
    s(this, "_renderer");
    s(this, "_rcasShader");
    s(this, "_spatialRcasShader");
    s(this, "_shadingChangeShader");
    s(this, "_depthClipShader");
    s(this, "_crossFrameReconstruct");
    s(this, "_device");
    s(this, "_constants");
    // Null while GPU timing is off: nothing is allocated, nothing attached.
    s(this, "_timer", null);
    s(this, "_gpuTiming");
    s(this, "_linearSampler");
    s(this, "_blitPass");
    s(this, "_easuPass");
    s(this, "_rcasPass");
    s(this, "_spatialRcasPass");
    s(this, "_reconstructPass");
    s(this, "_depthClipPass");
    // Bench-only `camera` identity state (unused in production).
    s(this, "_reprojectBuffer", null);
    s(this, "_reprojectData", new Float32Array(8));
    s(this, "_prevViewMatrix", new q());
    s(this, "_relativeView", new q());
    s(this, "_hasPrevView", !1);
    s(this, "_frameCamera", null);
    s(this, "_accumulatePass");
    s(this, "_exposurePass");
    s(this, "_generateReactivePass");
    s(this, "_shadingChangePass");
    s(this, "_debugPass");
    s(this, "_path", "temporal");
    s(this, "_displayWidth", 0);
    s(this, "_displayHeight", 0);
    s(this, "_renderWidth", 0);
    s(this, "_renderHeight", 0);
    s(this, "_ratio", 1);
    s(this, "_jitter");
    s(this, "_jitterEnabled", !0);
    // Stable objects behind the public jitter getters (no per-read allocation).
    s(this, "_jitterOut", { x: 0, y: 0 });
    s(this, "_jitterPreviousOut", { x: 0, y: 0 });
    // The camera's view state from before this frame's jitter, held while the
    // jitter is applied (beginFrame → endFrame). Restoring from it, rather
    // than clearing, keeps an app-set view offset (tiled/multi-screen) intact.
    s(this, "_viewSnapshot", null);
    s(this, "_frameIndex", 0);
    s(this, "_pendingReset", !0);
    s(this, "_warnedMsaa", !1);
    s(this, "_historyIndex", 0);
    s(this, "_depthIndex", 0);
    s(this, "_initialized", !1);
    s(this, "_generation", 0);
    s(this, "_deviceLost", !1);
    s(this, "_passes", /* @__PURE__ */ new Map());
    s(this, "_requests", /* @__PURE__ */ new Map());
    s(this, "_failures", /* @__PURE__ */ new Map());
    s(this, "_effectiveSettings", { ...this.settings });
    s(this, "_shadingActive", !1);
    s(this, "_debugActive", !1);
    // GPU-side working set (owned raw textures + the three-visible output)
    s(this, "_output", null);
    s(this, "_outputGPU", null);
    s(this, "_history", null);
    // Luminance-stability lock state (r = lock lifetime, g = locked luma,
    // b = shading-change age, a = resolved alpha), ping-ponged with history.
    s(this, "_locks", null);
    s(this, "_dilatedDepth", null);
    // Reconstructed previous depth (u32 = f32 bits), ping-ponged: one is
    // scattered into while the depth clip empties the other for next frame.
    s(this, "_reconstructedDepth", null);
    s(this, "_scatterIndex", 0);
    s(this, "_dilatedMotion", null);
    s(this, "_masks", null);
    s(this, "_easuOutput", null);
    // Auto-exposure state: 1×1 exposure value (r = exposure, g = avg luma,
    // b = host pre-exposure), ping-ponged so eye-adaptation can ease from last
    // frame's value.
    s(this, "_exposure", null);
    // 1×1 zero texture bound in place of a reactive mask when the caller
    // doesn't supply one (WebGPU zero-inits it, so reactivity reads 0).
    s(this, "_reactiveDummy", null);
    // Render-res target the auto-generated reactive mask is written into when
    // the caller passes an opaque-only color to diff against the final color.
    s(this, "_reactiveGenerated", null);
    // Production shading-change detector state.
    s(this, "_shadingLumaHistory", null);
    s(this, "_shadingSignal", null);
    // Per-block memory of past means (shadingChange.ts), ping-ponged with
    // history. Stale once a temporal frame ran without the detector: it is
    // zeroed before the detector next runs. The shader reads an all-zero
    // memory as empty: it suppresses nothing and restarts from the current mean.
    s(this, "_shadingBlockMemory", null);
    s(this, "_shadingMemoryStale", !1);
    //* Published Guides (contract: docs/temporal-guides.md)
    // The production working set is allocated as three StorageTextures so the
    // guides bundle is consumable outside (TSL texture() nodes, raw bind
    // groups); the raw fields above keep holding the GPU handles the encode
    // paths bind.
    s(this, "_guideTex", {
      dilatedMotion: null,
      dilatedDepth: null,
      masks: null,
      reactiveGenerated: null,
      shadingSignal: null,
      exposure: null,
      locks: null,
      history: null
    });
    s(this, "_guides", null);
    // Ping-pong halves most recently written, so the guides getters resolve
    // "current" vs "previous" correctly both mid-frame (between the split
    // dispatches) and after the frame-end index flips.
    s(this, "_latestDepthWrite", 0);
    s(this, "_latestHistoryWrite", 0);
    // A split frame is in flight: dispatchGuides() ran, dispatchUpscale()
    // hasn't. Guards against double-encoding the guides stage.
    s(this, "_guidesPending", !1);
    this._renderer = e.renderer, this._gpuTiming = e.gpuTiming ?? !1, this._rcasShader = e._rcasShader ?? at, this._spatialRcasShader = e._spatialRcasShader ?? null, this._shadingChangeShader = e._shadingChangeShader ?? null, this._depthClipShader = e._depthClipShader ?? null, this._crossFrameReconstruct = e._crossFrameReconstruct ?? null;
  }
  /** Baseline device capability only; does not compile or allocate anything. */
  static isSupported(e) {
    const t = e.limits;
    return t.maxBindGroups >= 1 && t.maxBindingsPerBindGroup >= 13 && t.maxSampledTexturesPerShaderStage >= 9 && t.maxStorageTexturesPerShaderStage >= 3 && t.maxStorageBuffersPerShaderStage >= 2 && t.maxUniformBuffersPerShaderStage >= 1 && t.maxSamplersPerShaderStage >= 1 && t.maxUniformBufferBindingSize >= L.SIZE && t.maxComputeWorkgroupSizeX >= 8 && t.maxComputeWorkgroupSizeY >= 8 && t.maxComputeInvocationsPerWorkgroup >= 64 && t.maxComputeWorkgroupStorageSize >= 1280;
  }
  /** Prepare the configured path. Call after renderer.init(); await before raw dispatch. */
  init() {
    return this.prepare();
  }
  /** Explicitly warms the current path and optional settings; also retries failed requests. */
  prepare() {
    this._ensureResources();
    const e = this._deviceLost ? Promise.reject(new Error("@pmndrs/upscaler: GPU device lost.")) : this._queuePreparation(!0);
    return e.catch(() => {
    }), e;
  }
  /** Mandatory passes are ready; newly requested optional passes may still be preparing. */
  get isReady() {
    return this._initialized && !this._deviceLost && this._mandatoryPasses().every((e) => this._passes.has(e));
  }
  /** The debug view actually used by the most recent frame (None while preparing). */
  get activeDebugView() {
    return this._effectiveSettings.debugView;
  }
  _ensureResources() {
    var i;
    if (this._initialized) return;
    const e = Z(this._renderer);
    this._device = e, this._deviceLost = !1;
    const t = this._generation;
    e.lost.then(() => {
      t === this._generation && (this._deviceLost = !0);
    }), this._constants = new L(e), this._gpuTiming && (this._timer = new H(e)), this._linearSampler = e.createSampler({
      label: "upscale-linear-clamp",
      magFilter: "linear",
      minFilter: "linear",
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge"
    }), (i = this._crossFrameReconstruct) != null && i.cameraCompensated && (this._reprojectBuffer = e.createBuffer({
      label: "upscale-reproject",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    })), this._jitter = new Ne(this._ratio), this._initialized = !0;
  }
  _mandatoryPasses() {
    if (this._path === "bilinear") return ["blit"];
    if (this._path === "spatial") return ["easu", "spatialRcas", "blit"];
    const e = this._crossFrameReconstruct ? ["reconstruct"] : ["reconstruct", "depthClip"];
    return this._path === "guides" ? e : [...e, "accumulate", "exposure", "generateReactive", "rcas", "blit"];
  }
  _requestPass(e, t) {
    var h;
    if (this._passes.has(e)) return Promise.resolve();
    if (this._failures.has(e)) {
      if (!t) return Promise.reject(this._failures.get(e));
      this._failures.delete(e), this._requests.delete(e);
    }
    const i = this._requests.get(e);
    if (i) return i;
    const r = {
      blit: ["blit", et],
      easu: ["easu", it],
      rcas: ["rcas", this._rcasShader],
      spatialRcas: ["rcas", this._spatialRcasShader ?? this._rcasShader],
      reconstruct: ["reconstruct", ((h = this._crossFrameReconstruct) == null ? void 0 : h.shader) ?? ot],
      depthClip: ["depth-clip", this._depthClipShader ?? nt],
      accumulate: ["accumulate", Ze],
      exposure: ["exposure", st],
      generateReactive: ["gen-reactive", rt],
      shadingChange: ["shading-change", this._shadingChangeShader ?? lt],
      debug: ["debug", tt]
    }, [a, o] = r[e], l = this._generation, u = F.create(this._device, a, o).then((c) => {
      if (l !== this._generation || this._deviceLost)
        throw new Error("@pmndrs/upscaler: preparation cancelled by disposal or device loss.");
      switch (this._passes.set(e, c), e) {
        case "blit":
          this._blitPass = c;
          break;
        case "easu":
          this._easuPass = c;
          break;
        case "rcas":
          this._rcasPass = c;
          break;
        case "spatialRcas":
          this._spatialRcasPass = c;
          break;
        case "reconstruct":
          this._reconstructPass = c;
          break;
        case "depthClip":
          this._depthClipPass = c;
          break;
        case "accumulate":
          this._accumulatePass = c;
          break;
        case "exposure":
          this._exposurePass = c;
          break;
        case "generateReactive":
          this._generateReactivePass = c;
          break;
        case "shadingChange":
          this._shadingChangePass = c;
          break;
        case "debug":
          this._debugPass = c;
          break;
      }
    }).catch((c) => {
      throw l === this._generation && !this._failures.has(e) && (this._failures.set(e, c), console.error("@pmndrs/upscaler: failed to prepare " + a, c)), c;
    });
    return this._requests.set(e, u), u;
  }
  _queuePreparation(e) {
    const t = this._mandatoryPasses();
    return this._path === "temporal" && (this.settings.detectShadingChanges && t.push("shadingChange"), this.settings.debugView !== T.None && t.push("debug")), Promise.all(t.filter((i) => !this._passes.has(i)).map((i) => this._requestPass(i, e))).then(() => {
    });
  }
  _startDispatch() {
    if (!this.isReady)
      throw Ce(this, "Upscaler", this._deviceLost ? "device-lost" : "preparing");
    this._queuePreparation(!1).catch(() => {
    });
    const e = this._path === "temporal" && this.settings.detectShadingChanges && this._passes.has("shadingChange"), t = this._path === "temporal" && this.settings.debugView !== T.None && this._passes.has("debug");
    (e && !this._shadingActive || t && !this._debugActive) && (this._pendingReset = !0, this._shadingMemoryStale = !0), this._shadingActive = e, this._debugActive = t, this._effectiveSettings = {
      ...this.settings,
      detectShadingChanges: e,
      debugView: t ? this.settings.debugView : T.None
    };
  }
  /**
   * (Re)configures resolutions and the active pipeline. Allocates the
   * working texture set — call on startup, resize, or mode change.
   * @param config - Display size, quality mode/ratio, and pipeline path
   */
  configure(e) {
    var t;
    if (this._ensureResources(), (t = this._timer) == null || t.reset(), this._path = e.path ?? "temporal", this._jitterEnabled = e.jitter ?? !0, this._displayWidth = Math.max(1, Math.floor(e.displayWidth)), this._displayHeight = Math.max(1, Math.floor(e.displayHeight)), e.renderWidth && e.renderHeight)
      this._renderWidth = Math.max(1, Math.floor(e.renderWidth)), this._renderHeight = Math.max(1, Math.floor(e.renderHeight)), this._ratio = this._displayWidth / this._renderWidth;
    else {
      this._ratio = e.customUpscaleRatio ?? B(e.qualityMode ?? b.Quality);
      const i = ze(this._displayWidth, this._displayHeight, this._ratio);
      this._renderWidth = i.width, this._renderHeight = i.height;
    }
    this._jitter.setRatio(this._ratio), this._allocateTextures(), this.resetHistory(), this._queuePreparation(!1).catch(() => {
    });
  }
  //* Accessors
  /** Render (input) resolution in pixels. */
  get renderWidth() {
    return this._renderWidth;
  }
  get renderHeight() {
    return this._renderHeight;
  }
  /** Display (output) resolution in pixels. */
  get displayWidth() {
    return this._displayWidth;
  }
  get displayHeight() {
    return this._displayHeight;
  }
  /** Current upscale ratio (display / render). */
  get upscaleRatio() {
    return this._ratio;
  }
  /** Number of jitter phases at the current ratio. */
  get jitterPhaseCount() {
    return this._jitter.phaseCount;
  }
  /**
   * This frame's sub-pixel jitter, in render pixels (`[-0.5, 0.5]` per axis).
   * x right, y down: the sample for render texel `(i, j)` sits at
   * `(i + 0.5 + x, j + 0.5 + y)` in the unjittered image's pixels, so a UV
   * offset is `(x / renderWidth, y / renderHeight)` and an NDC offset is
   * `(2x / renderWidth, −2y / renderHeight)`. It is exactly the offset
   * {@link beginFrame} applies to the camera's view (before scaling into an
   * app-set view offset's units) and the value the shaders reconcile history
   * against. `(0, 0)` when jitter is disabled or the path isn't `temporal`.
   * Valid from `beginFrame()` until the next one. The object is reused across
   * reads; copy it to keep a value.
   */
  get jitter() {
    return this._readJitter(this._jitterOut, !1);
  }
  /**
   * The previous frame's jitter, same convention as {@link jitter}: the
   * offset reprojection compensates against. On the first frame after a
   * reset history is discarded, so nothing uses it there.
   */
  get jitterPrevious() {
    return this._readJitter(this._jitterPreviousOut, !0);
  }
  /**
   * Index of this frame's {@link jitter} in
   * `generateJitterSequence(jitterPhaseCount)`, `0 … jitterPhaseCount − 1`.
   * `beginFrame()` advances before applying, so the first frame after
   * `configure()` or `resetHistory()` is phase 1, and phase 0 ends the cycle.
   * `0` when jitter is disabled or the path isn't `temporal`.
   */
  get jitterPhase() {
    return this._jittering ? this._jitter.phaseIndex : 0;
  }
  get _jittering() {
    return this._initialized && this._path === "temporal" && this._jitterEnabled;
  }
  _readJitter(e, t) {
    if (!this._jittering)
      return e.x = 0, e.y = 0, e;
    const [i, r] = t ? this._jitter.previous : this._jitter.current;
    return e.x = i, e.y = r, e;
  }
  /**
   * The upscaled result as a three texture — sample it on a fullscreen
   * quad or feed it into later post-processing. Values remain in the
   * caller's linear/HDR domain; presentation is the caller's responsibility.
   */
  get outputTexture() {
    if (!this._output)
      throw this._path === "guides" ? new Error(
        "@pmndrs/upscaler: the 'guides' path produces no upscaled output — consume the guides bundle instead (upscaler.guides)."
      ) : new Error("@pmndrs/upscaler: configure() must run before outputTexture is used.");
    return this._output;
  }
  /**
   * The published temporal-guides bundle (dilated motion/depth,
   * disocclusion, and the late data products) as ordinary three textures.
   * Available on the `temporal` and `guides` paths after `configure()`.
   * See {@link TemporalGuides} for each product's contract, and
   * docs/temporal-guides.md for the frame stages and consumer rules.
   */
  get guides() {
    if (!this._guides)
      throw new Error(
        "@pmndrs/upscaler: guides are only available on the temporal or guides paths, after configure()."
      );
    return this._guides;
  }
  /**
   * True while a split frame is in flight — {@link dispatchGuides} has run
   * this frame and {@link dispatchUpscale} hasn't yet. Lets a driver decide
   * between finishing the split frame and the monolithic {@link dispatch}.
   */
  get guidesPending() {
    return this._guidesPending;
  }
  /**
   * Per-pass GPU times (ms) of the latest timed frame, keyed by pass label.
   * Holds only the passes that frame ran, so summing it gives the frame's
   * upscale cost. Empty while {@link gpuTiming} is off, without
   * `timestamp-query` support, and for the first frame or so after timing
   * starts.
   */
  get gpuTimings() {
    var e;
    return ((e = this._timer) == null ? void 0 : e.timings) ?? ct;
  }
  /**
   * Whether per-pass GPU timing is collected. Off by default: nothing in the
   * pipeline reads the timings, they exist for profiling. Each timed frame
   * attaches timestamp writes to every pass, resolves the queries and maps a
   * readback buffer; a timer holds 8 query sets and 16 buffers. Turning it
   * off frees all of that and empties {@link gpuTimings}; turning it on
   * allocates on the spot (or at `init()`), and timings start a frame or so
   * later.
   */
  get gpuTiming() {
    return this._gpuTiming;
  }
  set gpuTiming(e) {
    var t;
    e !== this._gpuTiming && (this._gpuTiming = e, this._initialized && (e ? this._timer = new H(this._device) : ((t = this._timer) == null || t.dispose(), this._timer = null)));
  }
  /** Drops all temporal history on the next dispatch (camera cut etc.). */
  resetHistory() {
    this._pendingReset = !0, this._jitter.reset();
  }
  //* Frame Lifecycle
  /**
   * Starts a frame: advances the jitter sequence and applies it to the
   * camera as a sub-pixel view offset (same mechanism as three's TRAA).
   * The jitter composes with any view offset the app already set on the
   * camera (tiled or multi-screen rendering); {@link endFrame} restores
   * that offset exactly. No-op on non-temporal paths, or when jitter is
   * disabled (see the `jitter` config flag — the temporal path still
   * reprojects and accumulates, it just doesn't add the sub-pixel offset).
   * @param camera - The scene camera (perspective or orthographic)
   */
  beginFrame(e) {
    if (this._restoreView(), e.updateProjectionMatrix(), this.unjitteredProjectionMatrix.copy(e.projectionMatrix), this._path !== "temporal" || !this._jitterEnabled) return;
    this._jitter.advance();
    const [t, i] = this._jitter.current;
    this._viewSnapshot = Ue(
      e,
      t,
      i,
      this._renderWidth,
      this._renderHeight
    );
  }
  /**
   * Ends a frame: removes the jitter, putting the camera's view offset back
   * exactly as it was before {@link beginFrame} (none stays none; an
   * app-set offset keeps its values). No-op when no jitter was applied.
   * @param _camera - The camera passed to {@link beginFrame} (the restore
   * targets the camera recorded there)
   */
  endFrame(e) {
    this._restoreView();
  }
  _restoreView() {
    this._viewSnapshot && (Fe(this._viewSnapshot), this._viewSnapshot = null);
  }
  /**
   * Encodes and submits the upscaling passes for this frame. Call after
   * the scene has been rendered into the input textures.
   * @param inputs - Scene color (+ depth/velocity for the temporal path) and frame info
   * @param camera - The scene camera (near/far and projection type)
   */
  dispatch(e, t) {
    var a, o, l;
    if (this._startDispatch(), this._path === "guides")
      throw new Error(
        "@pmndrs/upscaler: the 'guides' path has no upscale — drive it with dispatchGuides()."
      );
    if (this._guidesPending)
      throw new Error(
        "@pmndrs/upscaler: a split frame is in flight — finish it with dispatchUpscale() instead of dispatch()."
      );
    if (!this._output || !this._outputGPU)
      throw new Error("@pmndrs/upscaler: configure() must run before dispatch().");
    this._writeConstants(e, t), this._constants.upload();
    const i = _(this._renderer, e.color);
    this._checkMsaa(i, "color");
    const r = this._device.createCommandEncoder({ label: "upscale" });
    switch ((a = this._timer) == null || a.beginFrame(this._frameIndex), this._path) {
      case "bilinear":
        this._encodeBlit(
          r,
          i.createView(),
          this._exposure[0].createView(),
          i.createView()
        );
        break;
      case "spatial":
        this._encodeSpatial(r, i);
        break;
      case "temporal":
        this._encodeTemporal(r, i, e);
        break;
    }
    (o = this._timer) == null || o.resolve(r), this._device.queue.submit([r.finish()]), (l = this._timer) == null || l.readback(), this._frameIndex++, this._pendingReset = !1, this._path === "temporal" && (this._historyIndex = 1 - this._historyIndex, this._depthIndex = 1 - this._depthIndex);
  }
  /**
   * Encodes and submits only the early geometry stage — the reconstruct
   * pass producing the {@link TemporalGuides} products `dilatedMotion`,
   * `dilatedDepth`, and `disocclusion` — so effects that run before the
   * final beauty color exists can consume them.
   *
   * On the `temporal` path this starts a split frame: render/composite the
   * final color afterwards, then finish with {@link dispatchUpscale}. On
   * the `guides` path this is the whole frame. Queue ordering makes the
   * outputs visible to any work submitted afterwards — no explicit sync.
   * @param inputs - Depth + velocity (+ optional reset/deltaTime)
   * @param camera - The scene camera (near/far and projection type)
   */
  dispatchGuides(e, t) {
    var r, a, o;
    if (this._startDispatch(), this._path !== "temporal" && this._path !== "guides")
      throw new Error(
        `@pmndrs/upscaler: dispatchGuides() requires the temporal or guides path (got '${this._path}').`
      );
    if (!this._dilatedMotion)
      throw new Error("@pmndrs/upscaler: configure() must run before dispatchGuides().");
    if (this._guidesPending)
      throw new Error(
        "@pmndrs/upscaler: dispatchGuides() already ran this frame — finish with dispatchUpscale()."
      );
    this._writeConstants(e, t), this._constants.upload();
    const i = this._device.createCommandEncoder({ label: "upscale-guides" });
    (r = this._timer) == null || r.beginFrame(this._frameIndex), this._encodeGuides(i, e), (a = this._timer) == null || a.resolve(i), this._device.queue.submit([i.finish()]), (o = this._timer) == null || o.readback(this._path === "guides"), this._path === "guides" ? (this._frameIndex++, this._pendingReset = !1, this._depthIndex = 1 - this._depthIndex) : this._guidesPending = !0;
  }
  /**
   * Finishes a split frame: encodes and submits everything after the
   * geometry stage (reactive, exposure, shading change, accumulate, and
   * the RCAS/output pass). Requires {@link dispatchGuides} earlier in the
   * same frame; equivalent to {@link dispatch} apart from the split.
   * @param inputs - Scene color (+ optional reactive/exposure inputs)
   * @param camera - The camera passed to {@link dispatchGuides}
   */
  dispatchUpscale(e, t) {
    var a, o, l;
    if (!this.isReady) throw new Error("@pmndrs/upscaler: await init() before dispatchUpscale().");
    if (this._path !== "temporal")
      throw new Error(
        `@pmndrs/upscaler: dispatchUpscale() requires the temporal path (got '${this._path}').`
      );
    if (!this._guidesPending)
      throw new Error(
        "@pmndrs/upscaler: call dispatchGuides() first (or use the all-in-one dispatch())."
      );
    if (!this._output || !this._outputGPU)
      throw new Error("@pmndrs/upscaler: configure() must run before dispatchUpscale().");
    this._writeConstants(e, t), this._constants.upload();
    const i = _(this._renderer, e.color);
    this._checkMsaa(i, "color");
    const r = this._device.createCommandEncoder({ label: "upscale-late" });
    (a = this._timer) == null || a.beginFrame(this._frameIndex), this._encodeLate(r, i, e), (o = this._timer) == null || o.resolve(r), this._device.queue.submit([r.finish()]), (l = this._timer) == null || l.readback(), this._guidesPending = !1, this._frameIndex++, this._pendingReset = !1, this._historyIndex = 1 - this._historyIndex, this._depthIndex = 1 - this._depthIndex;
  }
  /** Releases all GPU resources. */
  dispose() {
    var e, t, i;
    this._generation++, this._passes.clear(), this._requests.clear(), this._failures.clear(), this._shadingActive = !1, this._debugActive = !1, this._destroyTextures(), (e = this._constants) == null || e.dispose(), (t = this._reprojectBuffer) == null || t.destroy(), (i = this._timer) == null || i.dispose(), this._timer = null, this._initialized = !1;
  }
  //* Pass Encoding
  // `alpha` names the texture whose .a carries the caller's alpha. It is the
  // color input itself everywhere except the temporal path, where the input's
  // .a is the accumulation age and the resolved alpha lives in the locks
  // buffer (see accumulate.ts).
  _encodeBlit(e, t, i, r) {
    var l;
    const a = this._blitPass.createBindGroup([
      { buffer: this._constants.buffer },
      t,
      this._linearSampler,
      i,
      this._outputView(),
      r
    ]), o = e.beginComputePass({
      label: "upscale-blit",
      timestampWrites: (l = this._timer) == null ? void 0 : l.passDescriptor("blit")
    });
    this._blitPass.dispatch(o, a, this._displayWidth, this._displayHeight), o.end();
  }
  _encodeSpatial(e, t) {
    var o;
    const i = this._easuPass.createBindGroup([
      { buffer: this._constants.buffer },
      t.createView(),
      this._easuOutput.createView()
    ]), r = e.beginComputePass({
      label: "upscale-easu",
      timestampWrites: (o = this._timer) == null ? void 0 : o.passDescriptor("easu")
    });
    this._easuPass.dispatch(r, i, this._displayWidth, this._displayHeight), r.end();
    const a = this._exposure[0].createView();
    this._effectiveSettings.sharpness > 0 ? this._encodeRcas(
      e,
      this._easuOutput.createView(),
      a,
      this._easuOutput.createView()
    ) : this._encodeBlit(
      e,
      this._easuOutput.createView(),
      a,
      this._easuOutput.createView()
    );
  }
  _encodeTemporal(e, t, i) {
    if (!i.depth || !i.velocity)
      throw new Error("@pmndrs/upscaler: the temporal path requires depth and velocity inputs.");
    this._encodeGuides(e, { depth: i.depth, velocity: i.velocity }), this._encodeLate(e, t, i);
  }
  // Early stage — reconstruct (dilate + previous-depth scatter) then depth
  // clip. Produces the signal-agnostic geometry guides: dilated depth/motion,
  // disocclusion.
  _encodeGuides(e, t) {
    var y, C;
    const i = _(this._renderer, t.depth), r = _(this._renderer, t.velocity);
    this._checkMsaa(i, "depth"), this._checkMsaa(r, "velocity");
    const a = i.createView(
      i.format.includes("stencil") ? { aspect: "depth-only" } : void 0
    ), o = this._dilatedDepth[this._depthIndex], l = this._dilatedDepth[1 - this._depthIndex];
    this._latestDepthWrite = this._depthIndex;
    const u = this._renderWidth, h = this._renderHeight;
    if (this._crossFrameReconstruct) {
      this._encodeCrossFrameReconstruct(e, a, r, l, o);
      return;
    }
    this._scatterIndex = 1 - this._scatterIndex;
    const c = this._reconstructedDepth[this._scatterIndex], d = this._reconstructedDepth[1 - this._scatterIndex], m = this._reconstructPass.createBindGroup([
      { buffer: this._constants.buffer },
      a,
      r.createView(),
      o.createView(),
      this._dilatedMotion.createView(),
      { buffer: c }
    ]), p = e.beginComputePass({
      label: "upscale-reconstruct",
      timestampWrites: (y = this._timer) == null ? void 0 : y.passDescriptor("reconstruct")
    });
    this._reconstructPass.dispatch(p, m, u, h), p.end();
    const f = this._depthClipPass.createBindGroup([
      { buffer: this._constants.buffer },
      o.createView(),
      this._dilatedMotion.createView(),
      { buffer: c },
      this._masks.createView(),
      { buffer: d }
    ]), S = e.beginComputePass({
      label: "upscale-depth-clip",
      timestampWrites: (C = this._timer) == null ? void 0 : C.passDescriptor("depthClip")
    });
    this._depthClipPass.dispatch(S, f, u, h), S.end();
  }
  // Bench-only single-pass reconstruct identities (`cross-frame`, `camera`):
  // dilate + depth clip fused, against last frame's dilated depth.
  _encodeCrossFrameReconstruct(e, t, i, r, a) {
    var h;
    const o = [
      { buffer: this._constants.buffer },
      t,
      i.createView(),
      r.createView(),
      a.createView(),
      this._dilatedMotion.createView(),
      this._masks.createView()
    ];
    this._reprojectBuffer && (this._writeReproject(), o.push({ buffer: this._reprojectBuffer }));
    const l = this._reconstructPass.createBindGroup(o), u = e.beginComputePass({
      label: "upscale-reconstruct",
      timestampWrites: (h = this._timer) == null ? void 0 : h.passDescriptor("reconstruct")
    });
    this._reconstructPass.dispatch(u, l, this._renderWidth, this._renderHeight), u.end();
  }
  // Stages the `camera` variant's side uniform: the z row of
  // prevView * currentCameraWorld (current view space → previous view depth)
  // and the unjittered projection's unprojection terms. Runs once per frame
  // (the guides stage is encoded exactly once), so the previous view rolls
  // forward here.
  _writeReproject() {
    const e = this._frameCamera;
    e.updateMatrixWorld();
    const t = e.matrixWorldInverse;
    this._hasPrevView || this._prevViewMatrix.copy(t);
    const i = this._relativeView.multiplyMatrices(this._prevViewMatrix, e.matrixWorld).elements, r = this.unjitteredProjectionMatrix.elements, a = e.isPerspectiveCamera === !0, o = this._reprojectData;
    o[0] = -i[2], o[1] = -i[6], o[2] = -i[10], o[3] = -i[14], o[4] = 1 / r[0], o[5] = 1 / r[5], o[6] = a ? r[8] : -r[12], o[7] = a ? r[9] : -r[13], this._device.queue.writeBuffer(this._reprojectBuffer, 0, o), this._prevViewMatrix.copy(t), this._hasPrevView = !0;
  }
  // Late stage — everything that needs the final beauty color: reactive,
  // exposure, shading change, accumulate, and the output pass.
  _encodeLate(e, t, i) {
    var ie, re, se, ae, oe;
    const r = this._dilatedDepth[this._depthIndex], a = this._history[this._historyIndex];
    this._latestHistoryWrite = 1 - this._historyIndex;
    const o = this._history[1 - this._historyIndex], l = this._locks[this._historyIndex], u = this._locks[1 - this._historyIndex], h = this._exposure[this._historyIndex], c = this._exposure[1 - this._historyIndex];
    let d;
    if (i.reactiveOpaqueColor) {
      let g = this._reactiveDummy.createView();
      if (i.reactive) {
        const R = _(this._renderer, i.reactive);
        if (R === this._reactiveGenerated)
          throw new Error(
            "@pmndrs/upscaler: `reactive` must not be the generated mask itself (guides.reactive) while `reactiveOpaqueColor` is set — the generator writes that texture. Pass one of the two, not both."
          );
        g = R.createView();
      }
      const E = _(this._renderer, i.reactiveOpaqueColor), V = this._generateReactivePass.createBindGroup([
        { buffer: this._constants.buffer },
        E.createView(),
        t.createView(),
        this._reactiveGenerated.createView(),
        g
      ]), G = e.beginComputePass({
        label: "upscale-gen-reactive",
        timestampWrites: (ie = this._timer) == null ? void 0 : ie.passDescriptor("genReactive")
      });
      this._generateReactivePass.dispatch(
        G,
        V,
        this._renderWidth,
        this._renderHeight
      ), G.end(), d = this._reactiveGenerated.createView();
    } else i.reactive ? d = _(this._renderer, i.reactive).createView() : d = this._reactiveDummy.createView();
    const m = i.exposureTexture ? _(this._renderer, i.exposureTexture).createView() : this._reactiveDummy.createView(), p = i.preExposureTexture ? _(this._renderer, i.preExposureTexture).createView() : this._reactiveDummy.createView(), f = this._exposurePass.createBindGroup([
      { buffer: this._constants.buffer },
      t.createView(),
      this._linearSampler,
      h.createView(),
      c.createView(),
      m,
      p
    ]), S = e.beginComputePass({
      label: "upscale-exposure",
      timestampWrites: (re = this._timer) == null ? void 0 : re.passDescriptor("exposure")
    });
    this._exposurePass.dispatch(S, f, 8, 8), S.end();
    let y = this._reactiveDummy.createView();
    if (!this._effectiveSettings.detectShadingChanges) this._shadingMemoryStale = !0;
    else {
      const g = this._shadingBlockMemory[this._historyIndex];
      this._shadingMemoryStale && (this._shadingMemoryStale = !1, this._device.queue.writeTexture(
        { texture: g },
        new Uint8Array(g.width * g.height * 16),
        { bytesPerRow: g.width * 16 },
        { width: g.width, height: g.height }
      ));
      const E = this._shadingLumaHistory[this._historyIndex], V = this._shadingLumaHistory[1 - this._historyIndex], G = this._shadingChangePass.createBindGroup([
        { buffer: this._constants.buffer },
        t.createView(),
        E.createView(),
        this._dilatedMotion.createView(),
        c.createView(),
        h.createView(),
        V.createView(),
        this._shadingSignal.createView(),
        this._masks.createView(),
        g.createView(),
        this._shadingBlockMemory[1 - this._historyIndex].createView()
      ]), R = e.beginComputePass({
        label: "upscale-shading-change",
        timestampWrites: (se = this._timer) == null ? void 0 : se.passDescriptor("shadingChange")
      });
      this._shadingChangePass.dispatch(
        R,
        G,
        Math.max(1, Math.ceil(this._renderWidth / 2)),
        Math.max(1, Math.ceil(this._renderHeight / 2))
      ), R.end(), y = this._shadingSignal.createView();
    }
    const C = this._accumulatePass.createBindGroup([
      { buffer: this._constants.buffer },
      t.createView(),
      this._dilatedMotion.createView(),
      this._masks.createView(),
      a.createView(),
      this._linearSampler,
      o.createView(),
      l.createView(),
      u.createView(),
      c.createView(),
      d,
      h.createView(),
      y
    ]), M = e.beginComputePass({
      label: "upscale-accumulate",
      timestampWrites: (ae = this._timer) == null ? void 0 : ae.passDescriptor("accumulate")
    });
    if (this._accumulatePass.dispatch(
      M,
      C,
      this._displayWidth,
      this._displayHeight
    ), M.end(), this._effectiveSettings.debugView !== T.None) {
      const g = this._debugPass.createBindGroup([
        { buffer: this._constants.buffer },
        this._dilatedMotion.createView(),
        this._masks.createView(),
        r.createView(),
        o.createView(),
        u.createView(),
        c.createView(),
        t.createView(),
        d,
        this._outputView()
      ]), E = e.beginComputePass({
        label: "upscale-debug",
        timestampWrites: (oe = this._timer) == null ? void 0 : oe.passDescriptor("output")
      });
      this._debugPass.dispatch(
        E,
        g,
        this._displayWidth,
        this._displayHeight
      ), E.end();
    } else this._effectiveSettings.sharpness > 0 ? this._encodeRcas(
      e,
      o.createView(),
      c.createView(),
      u.createView()
    ) : this._encodeBlit(
      e,
      o.createView(),
      c.createView(),
      u.createView()
    );
  }
  // See _encodeBlit for what `alpha` is bound to on each path.
  _encodeRcas(e, t, i, r) {
    var u;
    const a = this._path === "spatial" ? this._spatialRcasPass : this._rcasPass, o = a.createBindGroup([
      { buffer: this._constants.buffer },
      t,
      i,
      this._outputView(),
      r
    ]), l = e.beginComputePass({
      label: "upscale-rcas",
      timestampWrites: (u = this._timer) == null ? void 0 : u.passDescriptor("rcas")
    });
    a.dispatch(l, o, this._displayWidth, this._displayHeight), l.end();
  }
  // FSR is itself the anti-aliaser (the temporal path is a TAA-class
  // resolver — that's what Native AA mode is), so it wants an aliased,
  // single-sample, jittered render. A multisampled input can't even bind to
  // the compute passes as a texture_2d, and would waste the MSAA cost. Warn
  // once (cheap: one property read) rather than let bind-group creation fail
  // with an opaque validation error.
  _checkMsaa(e, t) {
    this._warnedMsaa || e.sampleCount <= 1 || (this._warnedMsaa = !0, console.warn(
      `@pmndrs/upscaler: the ${t} input is multisampled (sampleCount=${e.sampleCount}). FSR does its own anti-aliasing — feed it an aliased, single-sample, jittered render with MSAA disabled. Multisampled inputs are not supported.`
    ));
  }
  // Storage bindings must view exactly one mip level — pin it explicitly
  // rather than trusting the texture to be single-mip.
  _outputView() {
    return this._outputGPU.createView({ baseMipLevel: 0, mipLevelCount: 1 });
  }
  //* Constants Staging
  _baseFlags() {
    let e = 0;
    return this._pendingReset && (e |= pe), this._renderer.reversedDepthBuffer && (e |= Be), e;
  }
  // Accepts either dispatch shape — the guides stage has no color, and every
  // field this reads is shared between the two input types.
  _writeConstants(e, t) {
    this._frameCamera = t;
    const i = this._constants;
    i.setRenderSize(this._renderWidth, this._renderHeight), i.setDisplaySize(this._displayWidth, this._displayHeight);
    const r = this.jitter, a = this.jitterPrevious;
    i.setJitter(r.x, r.y, a.x, a.y), i.setMotionScale(0.5, -0.5), i.setDepthNearFar(t.near, t.far), i.setSharpness(Math.min(1, Math.max(0, this._effectiveSettings.sharpness))), i.setMaxAccumulation(Math.max(1, this._effectiveSettings.maxAccumulation)), i.setExposure(this._effectiveSettings.exposure), i.setDeltaTime(e.deltaTime ?? 1 / 60), i.setFrameIndex(this._frameIndex), i.setDebugMode(this._effectiveSettings.debugView);
    let o = this._baseFlags();
    e.reset && (this._pendingReset = !0, o |= pe), t.isPerspectiveCamera && (o |= je), this._path === "temporal" && (o |= Ve), this._effectiveSettings.lockThinFeatures && (o |= qe), this._effectiveSettings.autoExposure && (o |= We), this._effectiveSettings.detectShadingChanges && (o |= Ye), (e.reactive || e.reactiveOpaqueColor) && (o |= Xe), e.exposureTexture && (o |= $e), this._effectiveSettings.rcasDenoise && (o |= Ke), i.setFlags(o);
  }
  //* Texture Allocation
  _createTexture(e, t, i, r, a = 0) {
    return this._device.createTexture({
      label: `upscale-${e}`,
      size: { width: t, height: i },
      format: r,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | a
    });
  }
  // Allocates a working texture through three (same mechanism as the output)
  // so it is publishable in the guides bundle: the three StorageTexture is
  // what consumers sample, the raw handle is what our passes bind.
  _createSharedTexture(e, t, i, r) {
    const a = new K(t, i);
    switch (a.name = `upscale-${e}`, a.colorSpace = W, a.generateMipmaps = !1, r) {
      case "r32float":
        a.format = ve, a.type = xe, a.minFilter = U, a.magFilter = U;
        break;
      case "rgba8unorm":
        a.format = Y, a.type = Me;
        break;
      case "rgba16float":
        a.format = Y, a.type = X;
        break;
    }
    return this._renderer.initTexture(a), { tex: a, gpu: _(this._renderer, a) };
  }
  _allocateTextures() {
    this._destroyTextures();
    const e = this._renderWidth, t = this._renderHeight, i = this._displayWidth, r = this._displayHeight, a = this._path === "guides";
    if (!a) {
      this._output = new K(i, r), this._output.name = "upscale-output", this._output.colorSpace = W, this._output.type = X, this._output.generateMipmaps = !1, this._renderer.initTexture(this._output), this._outputGPU = _(this._renderer, this._output);
      const o = this._createSharedTexture("exposure-0", 1, 1, "rgba16float"), l = this._createSharedTexture("exposure-1", 1, 1, "rgba16float");
      this._guideTex.exposure = [o.tex, l.tex], this._exposure = [o.gpu, l.gpu], this._reactiveDummy = this._device.createTexture({
        label: "upscale-reactive-dummy",
        size: { width: 1, height: 1 },
        format: "r8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING
      });
    }
    if (this._path === "spatial" && (this._easuOutput = this._createTexture("easu-output", i, r, "rgba16float")), this._path === "temporal" || a) {
      const o = this._createSharedTexture("dilated-depth-0", e, t, "r32float"), l = this._createSharedTexture("dilated-depth-1", e, t, "r32float");
      this._guideTex.dilatedDepth = [o.tex, l.tex], this._dilatedDepth = [o.gpu, l.gpu];
      const u = this._createSharedTexture("dilated-motion", e, t, "rgba16float");
      this._guideTex.dilatedMotion = u.tex, this._dilatedMotion = u.gpu;
      const h = this._createSharedTexture(
        "masks",
        e,
        t,
        "rgba8unorm"
      );
      if (this._guideTex.masks = h.tex, this._masks = h.gpu, !this._crossFrameReconstruct) {
        const c = (d) => {
          const m = this._device.createBuffer({
            label: `upscale-reconstructed-depth-${d}`,
            size: e * t * 4,
            usage: GPUBufferUsage.STORAGE,
            mappedAtCreation: !0
          });
          return new Uint32Array(m.getMappedRange()).fill(2139095040), m.unmap(), m;
        };
        this._reconstructedDepth = [c(0), c(1)];
      }
      this._latestDepthWrite = this._depthIndex;
    }
    if (this._path === "temporal") {
      const o = this._createSharedTexture("history-0", i, r, "rgba16float"), l = this._createSharedTexture("history-1", i, r, "rgba16float");
      this._guideTex.history = [o.tex, l.tex], this._history = [o.gpu, l.gpu];
      const u = this._createSharedTexture("locks-0", i, r, "rgba16float"), h = this._createSharedTexture("locks-1", i, r, "rgba16float");
      this._guideTex.locks = [u.tex, h.tex], this._locks = [u.gpu, h.gpu];
      const c = this._createSharedTexture("reactive-gen", e, t, "rgba8unorm");
      this._guideTex.reactiveGenerated = c.tex, this._reactiveGenerated = c.gpu, this._latestHistoryWrite = this._historyIndex, this._shadingLumaHistory = [
        this._createTexture("shading-luma-0", e, t, "r32float"),
        this._createTexture("shading-luma-1", e, t, "r32float")
      ];
      const d = this._createSharedTexture(
        "shading-signal",
        Math.max(1, Math.ceil(e / 2)),
        Math.max(1, Math.ceil(t / 2)),
        "r32float"
      );
      this._guideTex.shadingSignal = d.tex, this._shadingSignal = d.gpu;
      const m = Math.max(1, Math.ceil(e / 4)), p = Math.max(1, Math.ceil(t / 4) + Math.ceil(t / 8));
      this._shadingBlockMemory = [
        // COPY_DST: zeroed by queue.writeTexture when it goes stale.
        this._createTexture("shading-memory-0", m, p, "rgba32uint", GPUTextureUsage.COPY_DST),
        this._createTexture("shading-memory-1", m, p, "rgba32uint", GPUTextureUsage.COPY_DST)
      ], this._shadingMemoryStale = !1;
    }
    this._guides = this._path === "temporal" || a ? this._buildGuides() : null;
  }
  // The bundle resolves through getters so ping-ponged products always point
  // at the most recently written half — consumers re-read per frame.
  _buildGuides() {
    const e = this;
    return {
      get dilatedMotion() {
        return e._guideTex.dilatedMotion;
      },
      get dilatedDepth() {
        return e._guideTex.dilatedDepth[e._latestDepthWrite];
      },
      get previousDepth() {
        return e._guideTex.dilatedDepth[1 - e._latestDepthWrite];
      },
      get disocclusion() {
        return e._guideTex.masks;
      },
      get reactive() {
        return e._guideTex.reactiveGenerated;
      },
      get shadingChange() {
        return e._guideTex.shadingSignal;
      },
      get exposure() {
        var t;
        return ((t = e._guideTex.exposure) == null ? void 0 : t[e._latestHistoryWrite]) ?? null;
      },
      get lockStatus() {
        var t;
        return ((t = e._guideTex.locks) == null ? void 0 : t[e._latestHistoryWrite]) ?? null;
      },
      get history() {
        var t;
        return ((t = e._guideTex.history) == null ? void 0 : t[e._latestHistoryWrite]) ?? null;
      }
    };
  }
  _destroyTextures() {
    var t, i, r, a, o, l, u, h, c, d, m, p;
    (t = this._output) == null || t.dispose(), this._output = null, this._outputGPU = null, (i = this._easuOutput) == null || i.destroy(), this._easuOutput = null;
    const e = this._guideTex;
    (r = e.dilatedMotion) == null || r.dispose(), (a = e.masks) == null || a.dispose(), (o = e.reactiveGenerated) == null || o.dispose(), (l = e.shadingSignal) == null || l.dispose(), (u = e.dilatedDepth) == null || u.forEach((f) => f.dispose()), (h = e.exposure) == null || h.forEach((f) => f.dispose()), (c = e.locks) == null || c.forEach((f) => f.dispose()), (d = e.history) == null || d.forEach((f) => f.dispose()), this._guideTex = {
      dilatedMotion: null,
      dilatedDepth: null,
      masks: null,
      reactiveGenerated: null,
      shadingSignal: null,
      exposure: null,
      locks: null,
      history: null
    }, this._guides = null, this._guidesPending = !1, this._history = null, this._locks = null, this._dilatedDepth = null, (m = this._reconstructedDepth) == null || m.forEach((f) => f.destroy()), this._reconstructedDepth = null, this._dilatedMotion = null, this._masks = null, this._exposure = null, this._reactiveGenerated = null, this._shadingSignal = null, (p = this._reactiveDummy) == null || p.destroy(), this._reactiveDummy = null, this._shadingLumaHistory && (this._shadingLumaHistory.forEach((f) => f.destroy()), this._shadingLumaHistory = null), this._shadingBlockMemory && (this._shadingBlockMemory.forEach((f) => f.destroy()), this._shadingBlockMemory = null);
  }
}
const ut = x(
  v,
  O,
  /* wgsl */
  `
@group(0) @binding(1) var sourceTexture : texture_2d<f32>;
@group(0) @binding(2) var momentsOut : texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var coarseOut : texture_storage_2d<rgba16float, write>;

// Declared here, not in the shared constants chunk: only this standalone pass
// reads it, and touching WGSL_CONSTANTS re-fingerprints every shader.
const FLAG_MOMENTS_YCOCG : u32 = 2048u;

// Per-thread (scalar, scalar²), shared for the workgroup-local reduction.
var<workgroup> tileMoments : array<vec2f, 64>;

fn scalarOf(c : vec3f) -> f32 {
    return select(luma(c), (c.r + 2.0 * c.g + c.b) * 0.25, hasFlag(FLAG_MOMENTS_YCOCG));
}

@compute @workgroup_size(8, 8)
fn main(
    @builtin(global_invocation_id) gid : vec3u,
    @builtin(local_invocation_id) lid : vec3u,
    @builtin(local_invocation_index) lidx : u32,
) {
    let maxCoord = vec2i(C.renderSize) - 1;
    let coord = clamp(vec2i(gid.xy), vec2i(0), maxCoord);
    let s = scalarOf(textureLoad(sourceTexture, coord, 0).rgb);
    let m = vec2f(s, s * s);
    // Out-of-range stores are no-ops, so writing before the guard is safe.
    textureStore(momentsOut, vec2i(gid.xy), vec4f(m, 0.0, 0.0));
    tileMoments[lidx] = m;
    workgroupBarrier();

    // Grid guards sit AFTER the barrier: every invocation must reach it
    // (uniform control flow).
    if (any(vec2f(gid.xy) >= C.renderSize)) { return; }

    //* Coarse Level — 4×4 block means, one writer thread per block.
    if ((lid.x % 4u) != 0u || (lid.y % 4u) != 0u) { return; }
    var sum = vec2f(0.0);
    for (var y = 0u; y < 4u; y++) {
        for (var x = 0u; x < 4u; x++) {
            sum += tileMoments[(lid.y + y) * 8u + lid.x + x];
        }
    }
    let coarseCoord = vec2i(gid.xy) / 4;
    if (any(coarseCoord >= vec2i(textureDimensions(coarseOut)))) { return; }
    textureStore(coarseOut, coarseCoord, vec4f(sum / 16.0, 0.0, 0.0));
}
`
);
class bt {
  /**
   * @param options.renderer - An initialized `WebGPURenderer`
   */
  constructor(e) {
    s(this, "_renderer");
    s(this, "_device", null);
    s(this, "_constants", null);
    s(this, "_pass", null);
    s(this, "_preparing", null);
    s(this, "_generation", 0);
    s(this, "_lost", !1);
    s(this, "_space", "linear");
    s(this, "_width", 0);
    s(this, "_height", 0);
    s(this, "_moments", null);
    s(this, "_momentsGPU", null);
    s(this, "_coarse", null);
    s(this, "_coarseGPU", null);
    this._renderer = e.renderer;
  }
  /** Compile asynchronously. Configure first, then await before dispatch. */
  init() {
    if (this._lost) {
      const t = Promise.reject(new Error("@pmndrs/upscaler: MomentsPass GPU device lost."));
      return t.catch(() => {
      }), t;
    }
    if (this._pass && !this._lost) return Promise.resolve();
    if (this._preparing) return this._preparing;
    this._device || (this._device = Z(this._renderer), this._constants = new L(this._device));
    const e = this._generation;
    return this._preparing = F.create(this._device, "moments", ut).then((t) => {
      if (e !== this._generation || this._lost) throw new Error("MomentsPass preparation cancelled.");
      this._pass = t;
    }).catch((t) => {
      throw e === this._generation && (this._preparing = null, console.error("@pmndrs/upscaler: MomentsPass shader preparation failed.", t)), t;
    }), this._device.lost.then(() => {
      e === this._generation && (this._lost = !0);
    }), this._preparing.catch(() => {
    }), this._preparing;
  }
  /** Mandatory pipeline readiness. */
  get isReady() {
    return this._pass !== null && !this._lost;
  }
  /**
   * (Re)configures size and scalar space and allocates the output
   * textures. The space is a runtime flag, so one pipeline serves both.
   * @param config - Source size and scalar space
   */
  configure(e) {
    this._device || (this._device = Z(this._renderer), this._constants = new L(this._device)), this._space = e.space ?? "linear", this._width = Math.max(1, Math.floor(e.width)), this._height = Math.max(1, Math.floor(e.height)), this._constants.setRenderSize(this._width, this._height), this._constants.setFlags(this._space === "ycocg" ? Je : 0), this._constants.upload(), this._destroyOutputs();
    const t = (i, r, a) => {
      const o = new K(r, a);
      return o.name = `upscale-${i}`, o.colorSpace = W, o.format = Y, o.type = X, o.generateMipmaps = !1, this._renderer.initTexture(o), [o, _(this._renderer, o)];
    };
    [this._moments, this._momentsGPU] = t("moments", this._width, this._height), [this._coarse, this._coarseGPU] = t(
      "moments-coarse",
      Math.max(1, Math.ceil(this._width / 4)),
      Math.max(1, Math.ceil(this._height / 4))
    );
  }
  /** Per-pixel moments at source size (rgba16float; rg = E[x], E[x²]). */
  get moments() {
    if (!this._moments) throw new Error("@pmndrs/upscaler: MomentsPass.configure() first.");
    return this._moments;
  }
  /** 4×4 block-mean moments at ceil(source/4) (rgba16float; rg). */
  get coarseMoments() {
    if (!this._coarse) throw new Error("@pmndrs/upscaler: MomentsPass.configure() first.");
    return this._coarse;
  }
  /**
   * Encodes and submits the pass for this frame's source.
   * @param inputs - The texture to compute moments over (loaded per-texel,
   *   never filtered — any float format works)
   */
  dispatch(e) {
    if (!this.isReady) throw Ce(this, "MomentsPass", this._lost ? "device-lost" : "preparing");
    if (!this._pass || !this._momentsGPU || !this._coarseGPU)
      throw new Error("@pmndrs/upscaler: MomentsPass.configure() must run before dispatch().");
    const t = _(this._renderer, e.source), i = this._pass.createBindGroup([
      { buffer: this._constants.buffer },
      t.createView(),
      this._momentsGPU.createView({ baseMipLevel: 0, mipLevelCount: 1 }),
      this._coarseGPU.createView({ baseMipLevel: 0, mipLevelCount: 1 })
    ]), r = this._device.createCommandEncoder({ label: "upscale-moments" }), a = r.beginComputePass({ label: "upscale-moments" });
    this._pass.dispatch(a, i, this._width, this._height), a.end(), this._device.queue.submit([r.finish()]);
  }
  _destroyOutputs() {
    var e, t;
    (e = this._moments) == null || e.dispose(), this._moments = null, this._momentsGPU = null, (t = this._coarse) == null || t.dispose(), this._coarse = null, this._coarseGPU = null;
  }
  /** Releases the output textures and GPU resources. */
  dispose() {
    var e;
    this._generation++, this._preparing = null, this._lost = !1, this._destroyOutputs(), (e = this._constants) == null || e.dispose(), this._constants = null, this._pass = null, this._device = null;
  }
}
class yt {
  /**
   * @param renderer - An initialized `WebGPURenderer`
   * @param options.shareVelocityMatrix - Set false when several passes share
   *   one renderer and only one should own the global `velocity` node
   *   projection (default true).
   * @param options.gpuTiming - Collect per-pass GPU times into
   *   `upscaler.gpuTimings` — see {@link Upscaler.gpuTiming} (default false).
   */
  constructor(e, t = {}) {
    s(this, "upscaler");
    s(this, "_renderer");
    s(this, "_mrtFull", $({ output: J, velocity: I }));
    s(this, "_mrtColorOnly", $({ output: J }));
    s(this, "_quad");
    s(this, "_quadMaterial");
    s(this, "_rt", null);
    s(this, "_readyUniform", Q(0));
    s(this, "_path", "temporal");
    s(this, "_reactive", null);
    s(this, "_reactiveOpaque", null);
    this._renderer = e, this.upscaler = new z({ renderer: e, gpuTiming: t.gpuTiming }), t.shareVelocityMatrix !== !1 && I.setProjectionMatrix(this.upscaler.unjitteredProjectionMatrix), this._quadMaterial = new w.NodeMaterial(), this._quadMaterial.depthTest = !1, this._quadMaterial.depthWrite = !1, this._quadMaterial.fog = !1, this._quadMaterial.transparent = !0, this._quadMaterial.blending = w.NoBlending, this._quad = new w.QuadMesh(this._quadMaterial);
  }
  /** Prepare after configuring; await before drawing. */
  init() {
    return this.upscaler.init();
  }
  /** The render target the scene is drawn into (color [+ velocity], depth). */
  get renderTarget() {
    return this._rt;
  }
  /** The upscaled linear/HDR result — sample or post-process before presentation. */
  get outputTexture() {
    return this.upscaler.outputTexture;
  }
  /**
   * (Re)builds the pipeline + render target for a size/path/quality and
   * resets history. Call on resize and on quality or path changes.
   * @param config - Display size, path and quality/ratio
   */
  configure(e) {
    var l;
    if (e.path === "guides")
      throw new Error(
        "@pmndrs/upscaler: UpscalePass presents an upscaled image — the 'guides' path produces none. Drive Upscaler directly (configure + dispatchGuides)."
      );
    this._path = e.path ?? "temporal";
    const t = e.ratio ?? B(e.quality ?? b.Quality);
    this.upscaler.configure({
      displayWidth: e.displayWidth,
      displayHeight: e.displayHeight,
      customUpscaleRatio: t,
      path: this._path
    });
    const i = this.upscaler.renderWidth, r = this.upscaler.renderHeight, a = this._path === "temporal";
    (l = this._rt) == null || l.dispose();
    const o = new w.DepthTexture(i, r);
    o.type = w.FloatType, this._rt = new w.RenderTarget(i, r, {
      // Attachment count MUST match the MRT output count used in draw().
      count: a ? 2 : 1,
      type: w.HalfFloatType,
      depthTexture: o
    }), this._rt.textures[0].name = "output", a && (this._rt.textures[1].name = "velocity"), this._quadMaterial.colorNode = we(ne(this._rt.textures[0]), ne(this.upscaler.outputTexture), this._readyUniform), this._quadMaterial.needsUpdate = !0;
  }
  /**
   * Renders the scene into the low-res target and runs the FSR passes. The
   * upscaled result lands in {@link outputTexture}; call {@link present} (or
   * sample the texture yourself) to display it.
   * @param scene - Scene to render
   * @param camera - Scene camera
   * @param deltaTime - Seconds since the previous frame
   */
  draw(e, t, i) {
    const r = this._rt;
    if (!r) return;
    const a = this._path === "temporal";
    this._readyUniform.value = this.upscaler.isReady ? 1 : 0, this.upscaler.isReady && this.upscaler.beginFrame(t), this._renderer.setMRT(a ? this._mrtFull : this._mrtColorOnly), this._renderer.setRenderTarget(r), this._renderer.render(e, t), this._renderer.setRenderTarget(null), this._renderer.setMRT(null), this.upscaler.isReady && this.upscaler.endFrame(t), this.upscaler.isReady && this.upscaler.dispatch(
      {
        color: r.textures[0],
        depth: r.depthTexture ?? void 0,
        velocity: a ? r.textures[1] : void 0,
        reactive: this._reactive ?? void 0,
        reactiveOpaqueColor: this._reactiveOpaque ?? void 0,
        deltaTime: i
      },
      t
    );
  }
  /**
   * Presents {@link outputTexture} using the renderer's output transform.
   * While a debug view is active (temporal path) the renderer's tone mapping
   * is skipped and only its output color space applies, so a debug value `v`
   * reaches the canvas as `v` encoded for that color space — not tone mapped.
   */
  present() {
    if (this._path !== "temporal" || this.upscaler.activeDebugView === T.None) {
      this._quad.render(this._renderer);
      return;
    }
    const e = this._renderer.toneMapping;
    this._renderer.toneMapping = w.NoToneMapping;
    try {
      this._quad.render(this._renderer);
    } finally {
      this._renderer.toneMapping = e;
    }
  }
  /**
   * Convenience: {@link draw} then {@link present}.
   * @param scene - Scene to render
   * @param camera - Scene camera
   * @param deltaTime - Seconds since the previous frame
   */
  renderScene(e, t, i) {
    this.draw(e, t, i), this.present();
  }
  /**
   * Merges runtime settings into `upscaler.settings`.
   * @param settings - Any subset of {@link RuntimeSettings}
   */
  applySettings(e) {
    Object.assign(this.upscaler.settings, e);
  }
  /**
   * Sets the render-resolution reactive mask fed to the next {@link draw}
   * (red channel = reactivity). Pass `null` to clear it.
   * @param texture - A render-res mask texture, or null
   */
  setReactiveMask(e) {
    this._reactive = e;
  }
  /**
   * Sets a render-res opaque-only color for the next {@link draw}; the
   * upscaler auto-generates the reactive mask from its difference with the
   * final render. An explicit mask set alongside it is max-merged into the
   * generated one, not ignored. Pass `null` to clear.
   * @param texture - A render-res opaque-only color texture, or null
   */
  setReactiveOpaqueColor(e) {
    this._reactiveOpaque = e;
  }
  /**
   * Releases the render target, the present material and the upscaler's GPU
   * resources. The quad's geometry is three's module-level shared quad, owned
   * by every `QuadMesh`, so it is deliberately left alone.
   */
  dispose() {
    var e;
    (e = this._rt) == null || e.dispose(), this._rt = null, this._quadMaterial.dispose(), this.upscaler.dispose();
  }
}
function ht(n) {
  const e = n.OnBeforeRenderPipeline, t = n.OnAfterRenderPipeline;
  return typeof e != "function" || typeof t != "function" ? null : {
    onBefore: e,
    onAfter: t
  };
}
function dt(n, e, t, i) {
  const r = n == null ? void 0 : n.renderPipeline;
  if (!r) return "none";
  if (i) {
    const o = n.renderPipelineState;
    if (o) {
      if (o.viewOffsetOwner === e) return "installed";
      if (o.viewOffsetOwner) return "conflict";
      o.viewOffsetOwner = e;
    }
    return i.onBefore(t.before), i.onAfter(t.after), "events";
  }
  const a = r.context;
  return a ? a.onBeforeRenderPipeline === t.before ? "installed" : a.onBeforeRenderPipeline || a.onAfterRenderPipeline ? "conflict" : (a.onBeforeRenderPipeline = t.before, a.onAfterRenderPipeline = t.after, "legacy") : "none";
}
const fe = ht(Ae);
let me = !1, _e = !1, ge = !1;
class Pe extends be {
  constructor(t, i, r, a, o = {}) {
    super("vec4");
    s(this, "isFSR3Node", !0);
    s(this, "_color");
    s(this, "_depth");
    s(this, "_velocity");
    // Optional reactive inputs — an explicit mask, and/or an opaque-color
    // buffer we auto-diff into one (with both, the explicit mask max-merges
    // into the generated one). Both render in-graph like the other inputs
    // (see setup).
    s(this, "_reactive");
    s(this, "_reactiveOpaqueColor");
    s(this, "_exposureTexture");
    // Linked guides node (split-frame sharing) — see UpscalerNodeOptions.guides.
    s(this, "_guidesNode");
    s(this, "_camera");
    s(this, "_options");
    // Temporal nodes default to jittered: a composable node's inputs render
    // in-graph under our jitter hook, so the offset lands and reconstruction
    // is free. Opt out for externally-rendered / noisy inputs (see
    // UpscalerNodeOptions.jitter).
    s(this, "_jitter");
    // Whether this node actually owns the jitter in the current pipeline build:
    // `_jitter` minus the cases where another node (TRAA/TAAU) claimed the
    // camera view offset first, or no pipeline hook could be installed.
    // Drives the upscaler's jitter config.
    s(this, "_jitterActive");
    // One-shot guard so a jittering temporal node that never receives depth +
    // velocity fails loudly instead of silently emitting nothing.
    s(this, "_warnedMissingInputs", !1);
    // True between a beginFrame and its endFrame. Guards the pipeline hooks so
    // a duplicated registration can't advance jitter twice per frame, and the
    // first frame after a pipeline rebuild (three runs the before-callbacks
    // before building the material that registers them) can't end a frame it
    // never began.
    s(this, "_frameOpen", !1);
    s(this, "_output", new D());
    s(this, "_input", new D());
    // `_`-prefixed on purpose: three walks a node's own public properties as
    // graph children, and this uniform belongs to whoever reads it.
    s(this, "_jitterUniform", Q(new D()));
    s(this, "_upscaler", null);
    s(this, "_configured", !1);
    s(this, "_textureNode", null);
    s(this, "_lastTime", 0);
    s(this, "_readyUniform", Q(0));
    // Stable instances: the hook installer recognises its own registration by
    // identity on a re-setup, so these must not be re-created per call.
    s(this, "_pipelineHooks", {
      before: () => {
        var i;
        if (this._frameOpen || !this._configured || !((i = this._upscaler) != null && i.isReady)) {
          this._jitterUniform.value.set(0, 0);
          return;
        }
        this._frameOpen = !0, this._upscaler.beginFrame(this._camera);
        const t = this._upscaler.jitter;
        this._jitterUniform.value.set(t.x, t.y);
      },
      after: () => {
        this._frameOpen && (this._frameOpen = !1, this._upscaler.endFrame(this._camera));
      }
    });
    this.updateBeforeType = ye.FRAME, this._color = t, this._depth = i, this._velocity = r, this._reactive = o.reactive ?? null, this._reactiveOpaqueColor = o.reactiveOpaqueColor ?? null, this._exposureTexture = o.exposureTexture ?? null, this._guidesNode = o.guides ?? null, this._camera = a, this._options = o, this._jitter = o.jitter ?? !0, this._jitterActive = this._jitter;
  }
  /** The underlying upscaler — inspect `.settings`, `.gpuTimings`, etc. */
  get upscaler() {
    return this._upscaler;
  }
  /**
   * This frame's jitter as a TSL `vec2` uniform, in render pixels, with
   * {@link Upscaler.jitter}'s convention (x right, y down; UV offset =
   * `jitterNode / renderSize`). Refreshed when the render pipeline frame
   * begins, before any in-graph input renders, so effects in the same graph
   * read this frame's value without a CPU round trip. `(0, 0)` while the node
   * runs unjittered (`jitter: false`, another node owns the view offset, or
   * the spatial path). The node instance is stable.
   */
  get jitterNode() {
    return this._jitterUniform;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setup(t) {
    const i = t.renderer;
    this._upscaler || (this._guidesNode ? (this._upscaler = this._guidesNode._acquireUpscaler(i), this._options.gpuTiming !== void 0 && (this._upscaler.gpuTiming = this._options.gpuTiming)) : this._upscaler = new z({ renderer: i, gpuTiming: this._options.gpuTiming }), this._jitter && I.setProjectionMatrix(this._upscaler.unjitteredProjectionMatrix));
    const r = t.getNodeProperties(this);
    if (this._guidesNode && (r.guidesNode = this._guidesNode), r.colorNode = this._color, this._depth && (r.depthNode = this._depth), this._velocity && (r.velocityNode = this._velocity), this._reactive && (r.reactiveNode = this._reactive), this._reactiveOpaqueColor && (r.reactiveOpaqueColorNode = this._reactiveOpaqueColor), this._exposureTexture && (r.exposureNode = this._exposureTexture), this._jitter && this._installJitterHooks(t.context), !this._configured) {
      i.getDrawingBufferSize(this._output);
      const a = this._options.ratio ?? B(this._options.quality ?? b.Quality);
      this._input.set(Math.max(1, this._output.x / a), Math.max(1, this._output.y / a)), this._configureUpscaler();
    }
    return this._textureNode || (this._textureNode = Se(this, this._upscaler.outputTexture)), we(this._color, this._textureNode, this._readyUniform);
  }
  _installJitterHooks(t) {
    const i = dt(t, this, this._pipelineHooks, fe);
    this._setJitterActive(i !== "conflict" && i !== "none"), !fe && !me && (me = !0, console.warn(
      "@pmndrs/upscaler: this three.js version predates the r186 render-pipeline events (OnBeforeRenderPipeline/OnAfterRenderPipeline). Support for three r184/r185 is deprecated and will be removed — please upgrade to three r186+."
    )), i === "none" && !ge ? (ge = !0, console.warn(
      "@pmndrs/upscaler: upscale() was built outside a RenderPipeline output graph (or inside another node's private material), so it cannot jitter the camera — running without jitter (no reconstruction beyond render resolution). Make it part of RenderPipeline.outputNode, or pass { jitter: false } to silence this."
    )) : i === "conflict" && !_e && (_e = !0, console.warn(
      "@pmndrs/upscaler: another node in this RenderPipeline (e.g. traa()/taau()) already jitters the camera, so upscale() will NOT apply its own jitter (no reconstruction beyond render resolution). Stacking a temporal AA with the upscaler is unsupported — double jitter/double history smears — and the upscaler already anti-aliases: remove the other temporal AA node."
    ));
  }
  /**
   * Degrades to (or recovers from) a non-jittered temporal upscale when the
   * pipeline's view offset belongs to another node (or no hook could be
   * installed). Without this the
   * upscaler would feed its own never-applied jitter into reconstruction and
   * pin the velocity node to a projection snapshot that never refreshes.
   */
  _setJitterActive(t) {
    t !== this._jitterActive && (this._jitterActive = t, I.setProjectionMatrix(t ? this._upscaler.unjitteredProjectionMatrix : null), t || this._jitterUniform.value.set(0, 0), this._configured && this._configureUpscaler());
  }
  _configureUpscaler() {
    this._upscaler.configure({
      displayWidth: Math.max(1, Math.round(this._output.x)),
      displayHeight: Math.max(1, Math.round(this._output.y)),
      renderWidth: Math.max(1, Math.round(this._input.x)),
      renderHeight: Math.max(1, Math.round(this._input.y)),
      path: this._options.path,
      jitter: this._jitterActive
    }), this._configured = !0, this._textureNode && (this._textureNode.value = this._upscaler.outputTexture);
  }
  /** Resolves the three `Texture` behind a pass/texture node. */
  _texture(t) {
    var i, r, a;
    return (t == null ? void 0 : t.value) ?? ((i = t == null ? void 0 : t.renderTarget) == null ? void 0 : i.texture) ?? ((a = (r = t == null ? void 0 : t.passNode) == null ? void 0 : r.renderTarget) == null ? void 0 : a.texture) ?? null;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  updateBefore(t) {
    var C, M;
    const i = t.renderer;
    if (this._readyUniform.value = (C = this._upscaler) != null && C.isReady ? 1 : 0, !((M = this._upscaler) != null && M.isReady)) return;
    const r = this._texture(this._color);
    if (!r) return;
    const a = (this._options.path ?? "temporal") === "temporal", o = this._depth ? this._texture(this._depth) : null, l = this._velocity ? this._texture(this._velocity) : null;
    if (a && (!o || !l)) {
      this._warnedMissingInputs || (this._warnedMissingInputs = !0, console.warn(
        "@pmndrs/upscaler: upscale() temporal path needs depth + velocity texture nodes; none resolved, so the node emits nothing. Pass them, or use upscaleSpatial(color) for a color-only spatial upscale."
      ));
      return;
    }
    let u;
    try {
      u = _(i, r);
    } catch {
      return;
    }
    i.getDrawingBufferSize(this._output);
    const h = Math.round(this._output.x) !== this._upscaler.displayWidth || Math.round(this._output.y) !== this._upscaler.displayHeight, c = u.width !== this._upscaler.renderWidth || u.height !== this._upscaler.renderHeight;
    (h || c) && (this._input.set(u.width, u.height), this._configureUpscaler());
    const d = typeof performance < "u" ? performance.now() : 0, m = this._lastTime ? Math.min((d - this._lastTime) / 1e3, 0.1) : 1 / 60;
    this._lastTime = d;
    const p = this._reactive ? this._texture(this._reactive) : null, f = this._reactiveOpaqueColor ? this._texture(this._reactiveOpaqueColor) : null, S = this._exposureTexture ? this._texture(this._exposureTexture) : null, y = {
      color: r,
      depth: o ?? void 0,
      velocity: l ?? void 0,
      reactive: p ?? void 0,
      reactiveOpaqueColor: f ?? void 0,
      exposureTexture: S ?? void 0,
      deltaTime: m
    };
    this._guidesNode && this._upscaler.guidesPending ? this._upscaler.dispatchUpscale(y, this._camera) : this._upscaler.dispatch(y, this._camera);
  }
  dispose() {
    var t;
    (t = this._upscaler) == null || t.dispose(), super.dispose();
  }
}
const pt = (n, e, t, i, r = {}) => (
  // Materialize the (possibly composited) color into a texture — same as
  // FSR1/TAAU do with their beauty input. depth/velocity are already pass
  // texture nodes, so they pass through untouched (matching TAAUNode). The
  // reactive inputs get the same convertToTexture treatment as color (a
  // passthrough for pass/texture nodes; the caller controls their resolution).
  ee(
    new Pe(N(n), e, t, i, {
      ...r,
      reactive: r.reactive ? N(r.reactive) : void 0,
      reactiveOpaqueColor: r.reactiveOpaqueColor ? N(r.reactiveOpaqueColor) : void 0
    })
  )
), ft = { isCamera: !0, near: 0.1, far: 2e3, isPerspectiveCamera: !1 }, wt = (n, e = {}) => ee(
  new Pe(N(n), null, null, ft, {
    ...e,
    path: "spatial",
    jitter: !1
  })
), St = (n, e, t = {}) => {
  const i = t.ratio ?? B(t.quality ?? b.Quality), r = ke(n, e);
  return r.setMRT($({ output: J, velocity: I })), r.setResolutionScale(1 / i), pt(r.getTextureNode("output"), r.getTextureNode("depth"), r.getTextureNode("velocity"), e, {
    // upscaleScene owns the render (the pass renders in-graph under this node),
    // so the jitter always lands — opt into it for free reconstruction
    // unless the caller explicitly overrode it.
    jitter: !0,
    ...t
  });
};
class mt extends be {
  constructor(t, i, r, a = {}) {
    super("vec4");
    s(this, "isTemporalGuidesNode", !0);
    s(this, "_depth");
    s(this, "_velocity");
    s(this, "_camera");
    s(this, "_gpuTiming");
    s(this, "_upscaler", null);
    // Linked = an UpscalerNode adopted our upscaler and owns configuration
    // (temporal path); standalone = we own it on the guides-only path.
    s(this, "_linked", !1);
    s(this, "_guideNodes", /* @__PURE__ */ new Map());
    s(this, "_warnedNull", /* @__PURE__ */ new Set());
    s(this, "_placeholder", null);
    s(this, "_size", new D());
    s(this, "_lastTime", 0);
    this.updateBeforeType = ye.FRAME, this._depth = t, this._velocity = i, this._camera = r, this._gpuTiming = a.gpuTiming;
  }
  /** The underlying upscaler — inspect `.guides`, `.gpuTimings`, etc. */
  get upscaler() {
    return this._upscaler;
  }
  /**
   * A stable texture node sampling the named guide product. Ping-ponged
   * products (`dilatedDepth`, `previousDepth`, `lockStatus`, `history`, …)
   * are re-pointed to the freshly-written half every frame, so this node
   * can be captured once at graph-construction time.
   * @param name - A {@link TemporalGuides} product name
   * @returns A texture node registered against this node (so consuming it
   *   pulls the guides dispatch into the graph, in dependency order)
   */
  getTextureNode(t) {
    let i = this._guideNodes.get(t);
    return i === void 0 && (i = Se(this, this._guideTexture(t) ?? this._placeholderTexture()), this._guideNodes.set(t, i)), i;
  }
  /**
   * Shares this node's {@link Upscaler} with an owning upscale node — the
   * linked-mode handshake behind `upscale(..., { guides })`. The owner takes
   * over configuration (temporal path, display size, jitter); this node
   * keeps dispatching the early stage.
   * @internal
   */
  _acquireUpscaler(t) {
    return this._upscaler || (this._upscaler = new z({ renderer: t, gpuTiming: this._gpuTiming })), this._linked = !0, this._upscaler;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setup(t) {
    const i = t.renderer;
    this._upscaler || (this._upscaler = new z({ renderer: i, gpuTiming: this._gpuTiming }), i.getDrawingBufferSize(this._size), this._configureStandalone(this._size.x, this._size.y));
    const r = t.getNodeProperties(this);
    return r.depthNode = this._depth, r.velocityNode = this._velocity, this._refreshGuideNodes(), this.getTextureNode("disocclusion");
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  updateBefore(t) {
    const i = t.renderer, r = this._upscaler;
    if (!(r != null && r.isReady)) return;
    const a = this._texture(this._depth), o = this._texture(this._velocity);
    if (!a || !o) return;
    let l;
    try {
      l = _(i, a);
    } catch {
      return;
    }
    if (this._linked) {
      try {
        r.guides;
      } catch {
        return;
      }
      if (r.guidesPending) return;
    } else (l.width !== r.renderWidth || l.height !== r.renderHeight) && this._configureStandalone(l.width, l.height);
    const u = typeof performance < "u" ? performance.now() : 0, h = this._lastTime ? Math.min((u - this._lastTime) / 1e3, 0.1) : 1 / 60;
    this._lastTime = u, r.dispatchGuides({ depth: a, velocity: o, deltaTime: h }, this._camera), this._refreshGuideNodes();
  }
  dispose() {
    var t, i;
    this._linked || (t = this._upscaler) == null || t.dispose(), (i = this._placeholder) == null || i.dispose(), super.dispose();
  }
  _configureStandalone(t, i) {
    this._upscaler.configure({
      displayWidth: Math.max(1, Math.round(t)),
      displayHeight: Math.max(1, Math.round(i)),
      renderWidth: Math.max(1, Math.round(t)),
      renderHeight: Math.max(1, Math.round(i)),
      path: "guides"
    });
  }
  /** Resolves the three `Texture` behind a pass/texture node. */
  _texture(t) {
    var i, r, a;
    return (t == null ? void 0 : t.value) ?? ((i = t == null ? void 0 : t.renderTarget) == null ? void 0 : i.texture) ?? ((a = (r = t == null ? void 0 : t.passNode) == null ? void 0 : r.renderTarget) == null ? void 0 : a.texture) ?? null;
  }
  _guideTexture(t) {
    if (!this._upscaler) return null;
    try {
      return this._upscaler.guides[t];
    } catch {
      return null;
    }
  }
  // 1×1 black stand-in so guide texture nodes can exist before configure().
  // Nearest-filtered so a transient bind never violates the r32float
  // non-filterable rule the real products are pinned for.
  _placeholderTexture() {
    return this._placeholder || (this._placeholder = new Re(new Float32Array([0]), 1, 1, ve, xe), this._placeholder.minFilter = U, this._placeholder.magFilter = U, this._placeholder.needsUpdate = !0), this._placeholder;
  }
  _refreshGuideNodes() {
    for (const [t, i] of this._guideNodes) {
      const r = this._guideTexture(t);
      r ? i.value = r : !this._linked && !this._warnedNull.has(t) && this._guideTexture("dilatedMotion") && (this._warnedNull.add(t), console.warn(
        `@pmndrs/upscaler: guide product '${t}' is null on the guides-only path — late products need the full temporal pipeline. Link the node via upscale(color, depth, velocity, camera, { guides }).`
      ));
    }
  }
}
const Ct = (n, e, t, i = {}) => ee(new mt(n, e, t, i));
export {
  T as DebugView,
  Ne as JitterSequence,
  bt as MomentsPass,
  He as QUALITY_MODE_RATIOS,
  b as QualityMode,
  mt as TemporalGuidesNode,
  yt as UpscalePass,
  z as Upscaler,
  Pe as UpscalerNode,
  De as UpscalerNotReadyError,
  he as generateJitterSequence,
  de as getJitterPhaseCount,
  B as getQualityModeRatio,
  ze as getRenderResolution,
  ue as halton,
  Ct as temporalGuides,
  pt as upscale,
  St as upscaleScene,
  wt as upscaleSpatial
};
