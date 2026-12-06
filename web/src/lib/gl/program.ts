// Compiles a WebGL program and looks up its inputs once.

export interface Program {
	program: WebGLProgram;
	attribute(name: string): number;
	uniform(name: string): WebGLUniformLocation | null;
}

export function compiled(gl: WebGL2RenderingContext, shaders: { vertex: string; fragment: string }): Program {
	const program = gl.createProgram();
	for (const [type, source] of [
		[gl.VERTEX_SHADER, shaders.vertex],
		[gl.FRAGMENT_SHADER, shaders.fragment],
	] as const) {
		const shader = gl.createShader(type)!;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`Graph shader: ${gl.getShaderInfoLog(shader)}`);
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Graph shader: ${gl.getProgramInfoLog(program)}`);
	const uniforms = new Map<string, WebGLUniformLocation | null>();
	return {
		program,
		attribute: (name) => gl.getAttribLocation(program, name),
		uniform: (name) => {
			if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
			return uniforms.get(name)!;
		},
	};
}
