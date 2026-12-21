use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlProgram, WebGlShader, WebGlUniformLocation};

pub(crate) struct Program {
    gl: Gl,
    handle: WebGlProgram,
    name: &'static str,
}

impl Program {
    pub(crate) fn new(
        gl: &Gl,
        name: &'static str,
        vertex_source: &str,
        fragment_source: &str,
    ) -> Result<Self, JsValue> {
        let vertex = Shader::compile(gl, name, "vertex", Gl::VERTEX_SHADER, vertex_source)?;
        let fragment = Shader::compile(gl, name, "fragment", Gl::FRAGMENT_SHADER, fragment_source)?;
        let program = Self {
            gl: gl.clone(),
            handle: gl
                .create_program()
                .ok_or_else(|| JsValue::from_str(&format!("{name}: could not create program")))?,
            name,
        };

        let handle = &program.handle;
        gl.attach_shader(handle, &vertex.handle);
        gl.attach_shader(handle, &fragment.handle);
        gl.link_program(handle);
        if gl.get_program_parameter(handle, Gl::LINK_STATUS).as_bool() != Some(true) {
            let log = gl.get_program_info_log(handle).unwrap_or_default();
            return Err(JsValue::from_str(&format!(
                "{name}: program link failed\n{log}"
            )));
        }
        gl.detach_shader(handle, &vertex.handle);
        gl.detach_shader(handle, &fragment.handle);
        Ok(program)
    }

    pub(crate) fn bind(&self) {
        self.gl.use_program(Some(&self.handle));
    }

    pub(crate) fn uniform(&self, name: &str) -> Result<WebGlUniformLocation, JsValue> {
        self.gl
            .get_uniform_location(&self.handle, name)
            .ok_or_else(|| {
                JsValue::from_str(&format!(
                    "{}: required uniform {name} is inactive",
                    self.name
                ))
            })
    }
}

impl Drop for Program {
    fn drop(&mut self) {
        self.gl.delete_program(Some(&self.handle));
    }
}

struct Shader<'a> {
    gl: &'a Gl,
    handle: WebGlShader,
}

impl<'a> Shader<'a> {
    fn compile(
        gl: &'a Gl,
        name: &str,
        stage: &str,
        kind: u32,
        source: &str,
    ) -> Result<Self, JsValue> {
        let shader = Self {
            gl,
            handle: gl.create_shader(kind).ok_or_else(|| {
                JsValue::from_str(&format!("{name}: could not create {stage} shader"))
            })?,
        };
        let handle = &shader.handle;
        gl.shader_source(handle, source);
        gl.compile_shader(handle);
        if gl
            .get_shader_parameter(handle, Gl::COMPILE_STATUS)
            .as_bool()
            != Some(true)
        {
            let log = gl.get_shader_info_log(handle).unwrap_or_default();
            return Err(JsValue::from_str(&format!(
                "{name}: {stage} shader compile failed\n{log}"
            )));
        }
        Ok(shader)
    }
}

impl Drop for Shader<'_> {
    fn drop(&mut self) {
        self.gl.delete_shader(Some(&self.handle));
    }
}
