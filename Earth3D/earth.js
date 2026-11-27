var canvas = document.getElementById("gl-canvas");
var gl = canvas.getContext("webgl");
var rows = 90, cols = 180;
var pointsArray = [], normalsArray = [], texCoordsArray = [], indices = [];
var theta = -2.15, tilt = 0.15, lightAngle = 0.7;
var rotating = true, movingLight = false;
var heightScale = 65;
var speed = document.getElementById("speed");

// 위도, 경도, 근사 최대 높이(m), 위도/경도 방향의 범위
var mountains = [
    [28, 86, 8800, 3, 12],    // 히말라야
    [33, 87, 4800, 7, 15],    // 티베트 고원
    [-18, -70, 6500, 23, 4],  // 안데스
    [43, -111, 4300, 15, 6],  // 로키
    [46, 10, 4800, 3, 5],     // 알프스
    [42, 44, 5600, 3, 5],     // 캅카스
    [35, 49, 3500, 5, 8],     // 이란 고원
    [9, 39, 4500, 5, 5],      // 에티오피아 고원
    [-3, 37, 5000, 5, 4],     // 동아프리카
    [-29, 29, 3400, 5, 4],    // 드라켄즈버그
    [60, -150, 6100, 5, 12],  // 알래스카
    [-5, 143, 4500, 3, 8],    // 뉴기니
    [-43, 171, 3700, 4, 3],   // 뉴질랜드
    [72, -42, 3000, 10, 12],  // 그린란드
    [-84, 0, 3000, 12, 180]   // 남극
];

var land = atob(landMask);
function getHeight(lat, lon) {
    var i = Math.max(0, Math.min(179, Math.floor(lat + 90)));
    var j = Math.floor((lon + 180 + 360) % 360);
    if (land.charCodeAt(i * 360 + j) === 0) return 0;
    var h = 200;
    for (var k = 0; k < mountains.length; k++) {
        var m = mountains[k];
        var a = (lat - m[0]) / m[3];
        var b = (((lon - m[1] + 540) % 360) - 180) / m[4];
        h = Math.max(h, m[2] * Math.exp(-0.5 * (a*a + b*b)));
    }
    return h;
}
function position(lat, lon) {
    var u = lat * Math.PI / 180;
    var v = lon * Math.PI / 180;
    var r = 1 + heightScale * getHeight(lat, lon) / 6371000;
    return [r * Math.cos(u) * Math.sin(v), r * Math.sin(u),
            r * Math.cos(u) * Math.cos(v)];
}
function subtract(a, b) { return a.map(function(x, i) { return x - b[i]; }); }
function cross(a, b) {
    return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
}
function normalize(a) {
    var d = Math.hypot(a[0], a[1], a[2]);
    return d > 0 ? a.map(function(x) { return x/d; }) : [0,1,0];
}
function makeSphere() {
    pointsArray = []; normalsArray = []; texCoordsArray = []; indices = [];
    for (var i = 0; i <= rows; i++) {
        var lat = -90 + 180 * i / rows;
        for (var j = 0; j <= cols; j++) {
            var lon = -180 + 360 * j / cols;
            var p = position(lat, lon);
            pointsArray.push(...p);
            // 주변 정점의 차이와 외적으로 지형의 법선 계산
            var n;
            if (i === 0 || i === rows) n = [0, i === 0 ? -1 : 1, 0];
            else {
                var du = subtract(position(lat, lon+2), position(lat, lon-2));
                var dv = subtract(position(lat+2, lon), position(lat-2, lon));
                n = normalize(cross(du, dv));
            }
            normalsArray.push(...n);
            texCoordsArray.push(j/cols, i/rows);
            if (i < rows && j < cols) {
                var a = i*(cols+1)+j, b = a+cols+1;
                indices.push(a, a+1, b, a+1, b+1, b);
            }
        }
    }
}
function mult(a,b) {
    var c = new Float32Array(16);
    for (var j=0;j<4;j++) for(var i=0;i<4;i++)
        for(var k=0;k<4;k++) c[j*4+i] += a[k*4+i]*b[j*4+k];
    return c;
}
function rotateY(a) {
    var c=Math.cos(a),s=Math.sin(a);
    return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1];
}
function rotateX(a) {
    var c=Math.cos(a),s=Math.sin(a);
    return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1];
}
function translate(z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,z,1]; }
function perspective() {
    var f=1/Math.tan(40*Math.PI/360), aspect=canvas.width/canvas.height;
    return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,-101/99,-1, 0,0,-200/99,0]);
}
function shader(id,type) {
    var s=gl.createShader(type);
    gl.shaderSource(s,document.getElementById(id).textContent);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
}
var program, buffers, indexBuffer, modelViewLoc, lightLoc;
function uploadSphere() {
    makeSphere();
    var arrays=[pointsArray,normalsArray,texCoordsArray];
    var names=["vPosition","vNormal","vTexCoord"];
    for(var i=0;i<3;i++) {
        gl.bindBuffer(gl.ARRAY_BUFFER,buffers[i]);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arrays[i]),gl.STATIC_DRAW);
        var loc=gl.getAttribLocation(program,names[i]);
        gl.vertexAttribPointer(loc,i===2?2:3,gl.FLOAT,false,0,0);
        gl.enableVertexAttribArray(loc);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
}
function init() {
    if(!gl) { document.getElementById("message").textContent="WebGL을 지원하는 브라우저가 필요합니다."; return; }
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clearColor(0.035,0.05,0.09,1);
    gl.enable(gl.DEPTH_TEST);
    program=gl.createProgram();
    gl.attachShader(program,shader("vertex-shader",gl.VERTEX_SHADER));
    gl.attachShader(program,shader("fragment-shader",gl.FRAGMENT_SHADER));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    buffers=[gl.createBuffer(),gl.createBuffer(),gl.createBuffer()];
    indexBuffer=gl.createBuffer();
    uploadSphere();
    modelViewLoc=gl.getUniformLocation(program,"modelViewMatrix");
    lightLoc=gl.getUniformLocation(program,"lightPosition");
    gl.uniformMatrix4fv(gl.getUniformLocation(program,"projectionMatrix"),false,perspective());
    var texture=gl.createTexture(), image=new Image();
    image.onload=function() {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.uniform1i(gl.getUniformLocation(program,"earthTexture"),0);
        requestAnimationFrame(render);
    };
    image.onerror=function(){document.getElementById("message").textContent="텍스처를 읽을 수 없습니다.";};
    image.src=earthImage;
}
var lastTime=0;
function render(time) {
    var dt=lastTime?Math.min((time-lastTime)/1000,0.05):0;
    lastTime=time;
    if(rotating) theta += dt * 0.35 * Number(speed.value);
    if(movingLight) lightAngle += dt * 0.5;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var modelViewMatrix=mult(translate(-3.8),mult(rotateX(tilt),rotateY(theta)));
    gl.uniformMatrix4fv(modelViewLoc,false,modelViewMatrix);
    gl.uniform3f(lightLoc,Math.sin(lightAngle),0.35,Math.cos(lightAngle));
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
    requestAnimationFrame(render);
}
document.getElementById("rotate").onclick=function(){
    rotating=!rotating; this.textContent=rotating?"회전 정지":"회전 시작";
};
document.getElementById("light").onclick=function(){
    movingLight=!movingLight; this.textContent=movingLight?"광원 이동 정지":"광원 이동 시작";
};
document.getElementById("height").oninput=function(){heightScale=Number(this.value); if(gl) uploadSphere();};
document.getElementById("reset").onclick=function(){
    theta=-2.15; tilt=0.15; lightAngle=0.7; heightScale=65; speed.value=1;
    document.getElementById("height").value=65; rotating=true; movingLight=false;
    document.getElementById("rotate").textContent="회전 정지";
    document.getElementById("light").textContent="광원 이동 시작";
    if(gl) uploadSphere();
};
var dragging=false, lastX=0,lastY=0;
canvas.onpointerdown=function(e){dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);};
canvas.onpointermove=function(e){if(dragging){theta+=(e.clientX-lastX)*0.01;tilt+=(e.clientY-lastY)*0.01;lastX=e.clientX;lastY=e.clientY;}};
canvas.onpointerup=canvas.onpointercancel=function(){dragging=false;};
init();
