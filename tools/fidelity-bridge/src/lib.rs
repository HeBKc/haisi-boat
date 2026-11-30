use sp_fidelity::{fsr2::*, fsr3upscaler::*, types::*};
use sp_fidelity_wgpu::{
    FfxWgpuBackend, core_required_features, ffx_get_interface_wgpu, storage_textures_per_stage,
};
use std::{cell::RefCell, rc::Rc};
use wasm_bindgen::prelude::*;
use wgpu::webgpu::{GpuDevice, GpuTexture};

#[wasm_bindgen]
pub struct Fidelity {
    device: wgpu::Device,
    queue: wgpu::Queue,
}

#[wasm_bindgen]
impl Fidelity {
    #[wasm_bindgen]
    pub async fn request(fsr3: bool) -> Result<Self, JsError> {
        let mut descriptor = wgpu::InstanceDescriptor::new_without_display_handle();
        descriptor.backends = wgpu::Backends::BROWSER_WEBGPU;
        let instance = wgpu::Instance::new(descriptor);
        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::LowPower,
                ..Default::default()
            })
            .await?;
        let features = core_required_features();
        let effect = if fsr3 {
            FfxEffect::Fsr3Upscaler
        } else {
            FfxEffect::Fsr2
        };
        let required = storage_textures_per_stage(effect).unwrap();
        if !adapter.features().contains(features)
            || adapter.limits().max_storage_textures_per_shader_stage < required
        {
            return Err(JsError::new(
                "The WebGPU adapter lacks FidelityFX upscaling requirements",
            ));
        }
        let limits = wgpu::Limits {
            max_storage_textures_per_shader_stage: required,
            ..wgpu::Limits::default()
        };
        let (device, queue) = adapter
            .request_device(&wgpu::DeviceDescriptor {
                required_limits: limits,
                required_features: features,
                ..Default::default()
            })
            .await?;
        Ok(Self { device, queue })
    }

    pub fn gpu_device(&self) -> GpuDevice {
        self.device.as_webgpu().unwrap().clone()
    }

    pub fn scaler(
        &self,
        fsr3: bool,
        width: u32,
        height: u32,
        input_width: u32,
        input_height: u32,
    ) -> Result<Scaler, JsError> {
        let (backend, backend_interface) = ffx_get_interface_wgpu(&self.device);
        let display = FfxDimensions2D { width, height };
        let input = FfxDimensions2D {
            width: input_width,
            height: input_height,
        };
        let effect = if fsr3 {
            let mut context = FfxFsr3UpscalerContext::default();
            ffx_fsr3_upscaler_context_create(
                &mut context,
                &FfxFsr3UpscalerContextDescription {
                    flags: FFX_FSR3UPSCALER_ENABLE_HIGH_DYNAMIC_RANGE,
                    max_render_size: input,
                    max_upscale_size: display,
                    fp_message: None,
                    backend_interface,
                },
            )
            .map_err(sdk_error)?;
            let descriptions =
                ffx_fsr3_upscaler_get_shared_resource_descriptions(&context).map_err(sdk_error)?;
            let shared = [
                descriptions.dilated_depth,
                descriptions.dilated_motion_vectors,
                descriptions.reconstructed_prev_nearest_depth,
            ]
            .into_iter()
            .map(|description| {
                let texture = backend
                    .borrow()
                    .ffx_create_texture_wgpu(FfxEffect::Fsr3Upscaler, &description)
                    .map_err(sdk_error)?;
                Ok((texture, description))
            })
            .collect::<Result<Vec<_>, JsError>>()?;
            Effect::Fsr3(context, shared)
        } else {
            let mut context = FfxFsr2Context::default();
            ffx_fsr2_context_create(
                &mut context,
                &FfxFsr2ContextDescription {
                    flags: FFX_FSR2_ENABLE_HIGH_DYNAMIC_RANGE,
                    max_render_size: input,
                    display_size: display,
                    fp_message: None,
                    backend_interface,
                },
            )
            .map_err(sdk_error)?;
            Effect::Fsr2(context)
        };
        Ok(Scaler {
            device: self.device.clone(),
            queue: self.queue.clone(),
            backend,
            display,
            input,
            effect,
        })
    }
}

fn sdk_error(code: impl std::fmt::Debug) -> JsError {
    JsError::new(&format!("FidelityFX: {code:?}"))
}

enum Effect {
    Fsr2(FfxFsr2Context),
    Fsr3(
        FfxFsr3UpscalerContext,
        Vec<(wgpu::Texture, FfxCreateResourceDescription<'static>)>,
    ),
}

#[wasm_bindgen]
pub struct Scaler {
    device: wgpu::Device,
    queue: wgpu::Queue,
    backend: Rc<RefCell<FfxWgpuBackend>>,
    display: FfxDimensions2D,
    input: FfxDimensions2D,
    effect: Effect,
}

#[wasm_bindgen]
impl Scaler {
    pub fn jitter(&self, frame: i32) -> Result<Vec<f32>, JsError> {
        let [render_width, display_width] = [self.input.width as i32, self.display.width as i32];
        let (x, y) = match self.effect {
            Effect::Fsr2(_) => ffx_fsr2_get_jitter_offset(
                frame,
                ffx_fsr2_get_jitter_phase_count(render_width, display_width),
            ),
            Effect::Fsr3(..) => ffx_fsr3_upscaler_get_jitter_offset(
                frame,
                ffx_fsr3_upscaler_get_jitter_phase_count(render_width, display_width),
            ),
        }
        .map_err(sdk_error)?;
        Ok(vec![x, y])
    }

    pub fn dispatch(
        &mut self,
        color: GpuTexture,
        depth: GpuTexture,
        motion: GpuTexture,
        output: GpuTexture,
        reactive: Option<GpuTexture>,
        frame: i32,
        camera_near: f32,
        camera_far: f32,
        camera_fov_angle_vertical: f32,
        frame_time_delta: f32,
        reset: bool,
    ) -> Result<(), JsError> {
        let jitter = self.jitter(frame)?;
        let jitter_offset = FfxFloatCoords2D {
            x: jitter[0],
            y: jitter[1],
        };
        let color = import(&self.device, color)?;
        let depth = import(&self.device, depth)?;
        let motion = import(&self.device, motion)?;
        let output = import(&self.device, output)?;
        let reactive = reactive
            .map(|texture| import(&self.device, texture))
            .transpose()?;
        let command_list = self
            .backend
            .borrow_mut()
            .ffx_get_command_list_wgpu(self.device.create_command_encoder(&Default::default()));
        let read = |texture, name| {
            self.backend.borrow_mut().ffx_get_resource_wgpu(
                texture,
                name,
                FFX_RESOURCE_STATE_COMPUTE_READ,
            )
        };
        let write = self.backend.borrow_mut().ffx_get_resource_wgpu(
            &output,
            "output",
            FFX_RESOURCE_STATE_UNORDERED_ACCESS,
        );
        let (color, depth, motion_vectors) = (
            read(&color, "color"),
            read(&depth, "depth"),
            read(&motion, "motion"),
        );
        let reactive = reactive
            .as_ref()
            .map(|texture| read(texture, "reactive"))
            .unwrap_or_default();
        // Three.js gives current minus previous in NDC. FidelityFX expects
        // previous minus current in pixels, measured from the top left.
        let motion_vector_scale = FfxFloatCoords2D {
            x: -0.5 * self.input.width as f32,
            y: 0.5 * self.input.height as f32,
        };
        let result = match &mut self.effect {
            Effect::Fsr2(context) => ffx_fsr2_context_dispatch(
                context,
                &FfxFsr2DispatchDescription {
                    command_list,
                    color,
                    depth,
                    motion_vectors,
                    reactive,
                    output: write,
                    motion_vector_scale,
                    jitter_offset,
                    render_size: self.input,
                    frame_time_delta,
                    pre_exposure: 1.,
                    reset,
                    camera_near,
                    camera_far,
                    camera_fov_angle_vertical,
                    view_space_to_meters_factor: 1.,
                    ..Default::default()
                },
            ),
            Effect::Fsr3(context, shared) => {
                let shared = |index: usize| {
                    let (texture, desc) = &shared[index];
                    self.backend.borrow_mut().ffx_get_described_resource_wgpu(
                        texture,
                        desc.resource_description,
                        desc.name,
                        FFX_RESOURCE_STATE_UNORDERED_ACCESS,
                    )
                };
                ffx_fsr3_upscaler_context_dispatch(
                    context,
                    &FfxFsr3UpscalerDispatchDescription {
                        command_list,
                        color,
                        depth,
                        motion_vectors,
                        reactive,
                        output: write,
                        motion_vector_scale,
                        jitter_offset,
                        render_size: self.input,
                        upscale_size: self.display,
                        dilated_depth: shared(0),
                        dilated_motion_vectors: shared(1),
                        reconstructed_prev_nearest_depth: shared(2),
                        frame_time_delta,
                        pre_exposure: 1.,
                        reset,
                        camera_near,
                        camera_far,
                        camera_fov_angle_vertical,
                        view_space_to_meters_factor: 1.,
                        ..Default::default()
                    },
                )
            }
        };
        let encoder = self
            .backend
            .borrow_mut()
            .ffx_take_command_list_wgpu(command_list)
            .ok_or_else(|| JsError::new("Missing FidelityFX encoder"))?;
        result.map_err(sdk_error)?;
        if let Some(error) = self.backend.borrow_mut().take_job_error() {
            return Err(sdk_error(error));
        }
        self.queue.submit([encoder.finish()]);
        Ok(())
    }
}

impl Drop for Scaler {
    fn drop(&mut self) {
        match &mut self.effect {
            Effect::Fsr2(context) => {
                let _ = ffx_fsr2_context_destroy(context);
            }
            Effect::Fsr3(context, _) => {
                let _ = ffx_fsr3_upscaler_context_destroy(context);
            }
        }
    }
}

fn import(device: &wgpu::Device, texture: GpuTexture) -> Result<wgpu::Texture, JsError> {
    let format = match JsValue::from(texture.format()).as_string().as_deref() {
        Some("rgba16float") => wgpu::TextureFormat::Rgba16Float,
        Some("r32float") => wgpu::TextureFormat::R32Float,
        Some("rg16float") => wgpu::TextureFormat::Rg16Float,
        Some("rgba8unorm") => wgpu::TextureFormat::Rgba8Unorm,
        _ => return Err(JsError::new("Unsupported FidelityFX texture format")),
    };
    let descriptor = wgpu::TextureDescriptor {
        label: None,
        size: wgpu::Extent3d {
            width: texture.width(),
            height: texture.height(),
            depth_or_array_layers: texture.depth_or_array_layers(),
        },
        mip_level_count: texture.mip_level_count(),
        sample_count: texture.sample_count(),
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::from_bits_truncate(texture.usage()),
        view_formats: &[],
    };
    Ok(device.create_texture_from_webgpu_handle(texture, &descriptor, None))
}
