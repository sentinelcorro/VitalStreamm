// ============================================================
//  Remote Patient Monitoring System - Backend + Website
//  Elsewedy University of Technology (SUT)
//  Two temperature sensors: DS18B20 (skin) + MLX90614 (body, contactless)
//  Run:  node index.js   ->   open  http://localhost:3000
// ============================================================

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mqtt = require('mqtt');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

let latest = { hr: 0, spo2: 0, temp: 0, tempIR: 0, time: Date.now() };
let history = [];
let alerts = [];

function checkAlerts(d) {
  const found = [];
  if (d.hr > 0) {
    if (d.hr > 120 || d.hr < 50) found.push({ type: 'Heart Rate', value: d.hr + ' bpm', level: 'red' });
    else if (d.hr > 100 || d.hr < 60) found.push({ type: 'Heart Rate', value: d.hr + ' bpm', level: 'yellow' });
  }
  if (d.spo2 > 0) {
    if (d.spo2 < 90) found.push({ type: 'SpO2', value: d.spo2 + ' %', level: 'red' });
    else if (d.spo2 < 95) found.push({ type: 'SpO2', value: d.spo2 + ' %', level: 'yellow' });
  }
  if (d.tempIR > 0) {
    if (d.tempIR > 38 || d.tempIR < 35) found.push({ type: 'Body Temp', value: d.tempIR + ' C', level: 'red' });
    else if (d.tempIR > 37.2) found.push({ type: 'Body Temp', value: d.tempIR + ' C', level: 'yellow' });
  }
  return found;
}

console.log('Trying to connect to MQTT broker (hivemq)...');
const client = mqtt.connect('mqtt://broker.hivemq.com:1883');

client.on('connect', () => {
  console.log('>>> Connected to MQTT broker!');
  client.subscribe('patient/1/vitals');
  console.log('>>> Subscribed. Waiting for data...\n');
});

client.on('error', (err) => { console.log('>>> MQTT ERROR:', err.message); });

client.on('message', (topic, message) => {
  try {
    const data = JSON.parse(message.toString());
    latest = { hr: 0, spo2: 0, temp: 0, tempIR: 0, ...data, time: Date.now() };
    history.push(latest);
    if (history.length > 40) history.shift();
    const found = checkAlerts(latest);
    found.forEach(a => alerts.unshift({ ...a, time: Date.now() }));
    if (alerts.length > 60) alerts = alerts.slice(0, 60);
    console.log('Received:', message.toString());
    io.emit('vitals', latest);
    if (found.length > 0) io.emit('newAlerts', alerts);
  } catch (e) {
    console.log('Bad message:', message.toString());
  }
});

app.get('/', (req, res) => res.send(SITE_HTML));

io.on('connection', (socket) => {
  socket.emit('vitals', latest);
  socket.emit('history', history);
  socket.emit('newAlerts', alerts);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('Website running at http://localhost:3000\n');
});

const SITE_HTML = `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>VitalStream - Remote Patient Monitoring System</title>
<script src="/socket.io/socket.io.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
  :root{
    --bg:#0A0F1A; --panel:#111A2B; --raise:#18233A;
    --line:#243049; --line-soft:#1b2438;
    --text:#E6EBF4; --muted:#8A96AD; --dim:#5d6a83;
    --heart:#FF5B6E; --spo2:#31CFE0; --skin:#F5B841; --body:#FF9F5A; --ok:#37D493;
    --display:'Space Grotesk',sans-serif;
    --sans:'IBM Plex Sans',sans-serif;
    --mono:'IBM Plex Mono',monospace;
  }
  *{margin:0;padding:0;box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{background:var(--bg);color:var(--text);font-family:var(--sans);line-height:1.6;-webkit-font-smoothing:antialiased;overflow-x:hidden}
  body::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:0;
    background-image:linear-gradient(var(--line-soft) 1px,transparent 1px),linear-gradient(90deg,var(--line-soft) 1px,transparent 1px);
    background-size:44px 44px;opacity:.35;mask-image:radial-gradient(circle at 50% 0%,#000 0%,transparent 75%);}
  .wrap{max-width:1140px;margin:0 auto;padding:0 24px;position:relative;z-index:1}
  nav{position:sticky;top:0;z-index:50;backdrop-filter:blur(12px);background:rgba(10,15,26,.78);border-bottom:1px solid var(--line);}
  .nav-in{max-width:1140px;margin:0 auto;padding:14px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
  .brand{display:flex;align-items:center;gap:11px;font-family:var(--display);font-weight:700;font-size:18px;letter-spacing:-.01em}
  .brand .mark{width:26px;height:16px;flex:none}
  .brand small{display:block;font-family:var(--mono);font-weight:400;font-size:10px;color:var(--muted);letter-spacing:.18em;margin-top:-2px}
  .nav-links{display:flex;gap:4px;flex-wrap:wrap}
  .nav-links button{font-family:var(--sans);font-size:13.5px;color:var(--muted);background:none;border:none;cursor:pointer;padding:8px 13px;border-radius:8px;transition:.16s}
  .nav-links button:hover{color:var(--text);background:var(--raise)}
  .nav-links button.on{color:var(--text);background:var(--raise)}
  .nav-links button.on::after{content:"";display:block;height:2px;border-radius:2px;margin-top:5px;background:linear-gradient(90deg,var(--heart),var(--spo2))}
  section.view{display:none;padding:56px 0 90px;animation:fade .4s ease}
  section.view.active{display:block}
  @keyframes fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  .eyebrow{font-family:var(--mono);font-size:11.5px;letter-spacing:.24em;text-transform:uppercase;color:var(--spo2);margin-bottom:16px}
  h1{font-family:var(--display);font-weight:700;font-size:clamp(34px,6vw,58px);line-height:1.02;letter-spacing:-.025em;margin-bottom:20px}
  h2{font-family:var(--display);font-weight:600;font-size:clamp(24px,4vw,34px);letter-spacing:-.02em;margin-bottom:14px}
  h3{font-family:var(--display);font-weight:600;font-size:19px;letter-spacing:-.01em;margin-bottom:8px}
  .lead{font-size:clamp(16px,2.2vw,19px);color:#c3cbdb;max-width:60ch}
  p.body{color:#c3cbdb;max-width:66ch;margin-bottom:14px}
  .hero{display:grid;grid-template-columns:1.15fr .85fr;gap:40px;align-items:center}
  @media(max-width:860px){.hero{grid-template-columns:1fr;gap:8px}}
  .hero .cta{display:flex;gap:12px;margin-top:30px;flex-wrap:wrap}
  .btn{font-family:var(--sans);font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;border:1px solid transparent;cursor:pointer;transition:.16s;text-decoration:none;display:inline-block}
  .btn.primary{background:var(--heart);color:#1a0509}
  .btn.primary:hover{filter:brightness(1.08);transform:translateY(-1px)}
  .btn.ghost{background:transparent;border-color:var(--line);color:var(--text)}
  .btn.ghost:hover{background:var(--raise);border-color:var(--muted)}
  .monitor{background:linear-gradient(180deg,#0d1524,#0a1120);border:1px solid var(--line);border-radius:16px;padding:18px;position:relative;overflow:hidden;box-shadow:0 30px 60px -30px rgba(0,0,0,.8)}
  .monitor .topbar{display:flex;justify-content:space-between;align-items:center;font-family:var(--mono);font-size:11px;color:var(--muted);margin-bottom:8px}
  .monitor .live{color:var(--heart);display:flex;align-items:center;gap:6px}
  .monitor .live .pip{width:7px;height:7px;border-radius:50%;background:var(--heart);animation:blink 1.1s infinite}
  @keyframes blink{50%{opacity:.25}}
  .ecg-box{height:120px;overflow:hidden;border-radius:8px;background:repeating-linear-gradient(90deg,#0c1422 0 1px,transparent 1px 24px),repeating-linear-gradient(0deg,#0c1422 0 1px,transparent 1px 24px),#080e19;position:relative}
  .ecg-track{position:absolute;top:0;left:0;height:100%;width:200%;display:flex;animation:sweep 6s linear infinite}
  .ecg-track svg{height:100%;width:50%}
  @keyframes sweep{from{transform:translateX(0)}to{transform:translateX(-50%)}}
  .mini{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}
  .mini div{background:#0c1422;border:1px solid var(--line-soft);border-radius:9px;padding:9px 11px}
  .mini .k{font-family:var(--mono);font-size:9.5px;letter-spacing:.14em;color:var(--muted);text-transform:uppercase}
  .mini .v{font-family:var(--mono);font-size:22px;font-weight:500;margin-top:2px}
  .mini .heart{color:var(--heart)}.mini .spo2{color:var(--spo2)}.mini .temp{color:var(--body)}
  .facts{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:var(--line);border:1px solid var(--line);border-radius:14px;overflow:hidden;margin-top:56px}
  @media(max-width:720px){.facts{grid-template-columns:repeat(2,1fr)}}
  .facts div{background:var(--bg);padding:20px}
  .facts .n{font-family:var(--display);font-weight:700;font-size:26px;letter-spacing:-.02em}
  .facts .l{font-size:12.5px;color:var(--muted);margin-top:3px}
  .grid{display:grid;gap:18px}
  .g3{grid-template-columns:repeat(3,1fr)}
  @media(max-width:820px){.g3{grid-template-columns:1fr}}
  .panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:22px}
  .panel.accent-heart{border-top:3px solid var(--heart)}
  .panel.accent-spo2{border-top:3px solid var(--spo2)}
  .panel.accent-skin{border-top:3px solid var(--skin)}
  .panel.accent-body{border-top:3px solid var(--body)}
  .panel .ic{font-family:var(--mono);font-size:11px;color:var(--muted);letter-spacing:.1em}
  .pipe{display:flex;align-items:stretch;gap:0;flex-wrap:wrap;margin-top:26px}
  .stage{flex:1;min-width:150px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px}
  .stage .num{font-family:var(--mono);font-size:11px;color:var(--spo2);letter-spacing:.1em}
  .stage h4{font-family:var(--display);font-size:16px;margin:6px 0 4px}
  .stage p{font-size:13px;color:var(--muted)}
  .arrow{display:flex;align-items:center;justify-content:center;color:var(--dim);font-size:20px;padding:0 6px}
  @media(max-width:820px){.arrow{transform:rotate(90deg);padding:6px 0}}
  table{width:100%;border-collapse:collapse;margin-top:8px;font-size:14px}
  th,td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--line-soft)}
  th{font-family:var(--mono);font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);font-weight:500}
  td{color:#cdd4e2}
  .tag{font-family:var(--mono);font-size:11px;padding:3px 9px;border-radius:20px;display:inline-block}
  .tag.green{background:rgba(55,212,147,.13);color:var(--ok)}
  .tag.yellow{background:rgba(245,184,65,.14);color:var(--skin)}
  .tag.red{background:rgba(255,91,110,.14);color:var(--heart)}
  .callout{background:linear-gradient(180deg,#1a1420,#141019);border:1px solid #3a2530;border-left:3px solid var(--skin);border-radius:12px;padding:18px 20px;margin-top:26px}
  .callout b{color:var(--skin)}
  .dash-head{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:18px}
  .conn{font-family:var(--mono);font-size:12px;padding:7px 13px;border-radius:20px;background:var(--panel);border:1px solid var(--line)}
  .conn.online{color:var(--ok)}.conn.offline{color:var(--heart)}
  .banner{border-radius:14px;padding:20px;margin-bottom:18px;text-align:center;font-family:var(--display);font-size:23px;font-weight:700;letter-spacing:.01em;border:1px solid var(--line);background:var(--panel);color:var(--muted)}
  .banner.green{background:rgba(55,212,147,.1);border-color:rgba(55,212,147,.4);color:var(--ok)}
  .banner.yellow{background:rgba(245,184,65,.1);border-color:rgba(245,184,65,.4);color:var(--skin)}
  .banner.red{background:rgba(255,91,110,.1);border-color:rgba(255,91,110,.45);color:var(--heart)}
  .vcards{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:18px}
  @media(max-width:820px){.vcards{grid-template-columns:repeat(2,1fr)}}
  @media(max-width:480px){.vcards{grid-template-columns:1fr}}
  .vcard{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px;transition:.2s}
  .vcard .label{font-size:12.5px;color:var(--muted);margin-bottom:6px}
  .vcard .value{font-family:var(--mono);font-size:38px;font-weight:500;letter-spacing:-.02em}
  .vcard .unit{font-size:14px;color:var(--muted)}
  .vcard .normal{font-family:var(--mono);font-size:10.5px;color:var(--dim);margin-top:8px}
  .vcard.green{border-color:var(--ok)}.vcard.green .value{color:var(--ok)}
  .vcard.yellow{border-color:var(--skin)}.vcard.yellow .value{color:var(--skin)}
  .vcard.red{border-color:var(--heart)}.vcard.red .value{color:var(--heart)}
  .vcard.info .value{color:var(--body)}
  .dash-grid{display:grid;grid-template-columns:2fr 1fr;gap:16px}
  @media(max-width:820px){.dash-grid{grid-template-columns:1fr}}
  .box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px}
  .box h3{font-size:15px;margin-bottom:14px;color:#c8cee0}
  .alert-item{display:flex;justify-content:space-between;padding:10px 12px;border-radius:8px;margin-bottom:8px;font-size:13px;background:#0f1728}
  .alert-item.red{border-left:3px solid var(--heart)}
  .alert-item.yellow{border-left:3px solid var(--skin)}
  .alert-time{color:var(--dim);font-family:var(--mono);font-size:11px}
  .no-alerts{color:var(--dim);font-size:13px;text-align:center;padding:22px}
  .sup{display:grid;grid-template-columns:repeat(2,1fr);gap:16px;margin:24px 0 8px}
  @media(max-width:640px){.sup{grid-template-columns:1fr}}
  .sup .panel .role{font-family:var(--mono);font-size:11px;color:var(--spo2);letter-spacing:.12em;text-transform:uppercase}
  .sup .panel .name{font-family:var(--display);font-size:20px;margin-top:4px}
  .mono{font-family:var(--mono)}
  footer{border-top:1px solid var(--line);padding:26px 0;color:var(--muted);font-size:13px}
  .foot-in{max-width:1140px;margin:0 auto;padding:0 24px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px}
  @media(max-width:600px){
    nav{background:#0A0F1A}
    .nav-in{padding:10px 14px;gap:8px}
    .brand{font-size:15px;gap:9px}
    .brand .mark{width:22px;height:14px}
    .brand small{font-size:8.5px;letter-spacing:.1em}
    .nav-links{gap:2px;width:100%;overflow-x:auto;flex-wrap:nowrap;padding-bottom:2px}
    .nav-links button{font-size:12.5px;padding:7px 9px;white-space:nowrap;flex:none}
    .nav-links button.on::after{margin-top:3px}
    .wrap{padding:0 15px}
    section.view{padding:30px 0 60px}
    h1{font-size:29px;line-height:1.08}
    .lead{font-size:15px}
    .facts{margin-top:30px}
    .facts .n{font-size:22px}
    .panel{padding:16px;overflow-x:auto}
    .box{padding:16px}
    th,td{padding:9px 8px;font-size:12px}
    .mono{word-break:break-word}
    .vcard .value{font-size:32px}
    h2{font-size:24px}
  }
  @media(prefers-reduced-motion:reduce){.ecg-track{animation:none}.monitor .live .pip{animation:none}section.view{animation:none}}
</style>
</head>
<body>
<nav>
  <div class="nav-in">
    <div class="brand">
      <svg class="mark" viewBox="0 0 52 32"><polyline points="0,16 12,16 16,6 22,26 28,10 32,16 52,16" fill="none" stroke="#FF5B6E" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg>
      <span>VitalStream<small>REMOTE PATIENT MONITOR</small></span>
    </div>
    <div class="nav-links" id="nav">
      <button data-v="home" class="on">Overview</button>
      <button data-v="how">How It Works</button>
      <button data-v="science">Science</button>
      <button data-v="monitor">Live Monitor</button>
      <button data-v="team">Team</button>
    </div>
  </div>
</nav>

<section class="view active" id="view-home">
 <div class="wrap">
  <div class="hero">
    <div>
      <div class="eyebrow">IoT / Biomedical Telemetry</div>
      <h1>A wristband that streams a patient's vitals to their doctor, live.</h1>
      <p class="lead">A wearable device continuously measures heart rate, blood-oxygen saturation and body temperature, then streams every reading over the internet to a dashboard where a doctor supervises the patient in real time - with instant, colour-coded alerts the moment a reading leaves its safe range.</p>
      <div class="cta">
        <a class="btn primary" data-goto="monitor">Open Live Monitor</a>
        <a class="btn ghost" data-goto="how">How it works</a>
      </div>
    </div>
    <div class="monitor">
      <div class="topbar"><span>PATIENT 001 / BEDSIDE</span><span class="live"><span class="pip"></span>LIVE</span></div>
      <div class="ecg-box">
        <div class="ecg-track">
          <svg viewBox="0 0 600 120" preserveAspectRatio="none"><polyline points="0,60 60,60 75,60 82,30 90,90 98,45 108,60 200,60 215,60 222,30 230,90 238,45 248,60 340,60 355,60 362,30 370,90 378,45 388,60 480,60 495,60 502,30 510,90 518,45 528,60 600,60" fill="none" stroke="#FF5B6E" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>
          <svg viewBox="0 0 600 120" preserveAspectRatio="none"><polyline points="0,60 60,60 75,60 82,30 90,90 98,45 108,60 200,60 215,60 222,30 230,90 238,45 248,60 340,60 355,60 362,30 370,90 378,45 388,60 480,60 495,60 502,30 510,90 518,45 528,60 600,60" fill="none" stroke="#FF5B6E" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>
        </div>
      </div>
      <div class="mini">
        <div><div class="k">Heart</div><div class="v heart">72</div></div>
        <div><div class="k">SpO2</div><div class="v spo2">98</div></div>
        <div><div class="k">Temp</div><div class="v temp">36.8</div></div>
      </div>
    </div>
  </div>
  <div class="facts">
    <div><div class="n">4</div><div class="l">Sensors on one wristband</div></div>
    <div><div class="n">&lt;1s</div><div class="l">From sensor to doctor's screen</div></div>
    <div><div class="n">MQTT</div><div class="l">Lightweight IoT transport</div></div>
    <div><div class="n">3</div><div class="l">Alert tiers / green / yellow / red</div></div>
  </div>
 </div>
</section>

<section class="view" id="view-how">
 <div class="wrap">
  <div class="eyebrow">System Architecture</div>
  <h2>From the wrist to the dashboard</h2>
  <p class="body">The wristband samples the patient's vitals every few seconds, packages them into a small JSON message, and publishes it to an MQTT broker. A backend service receives each reading instantly, stores it, applies the alert rules, and pushes the update straight to the doctor's dashboard.</p>
  <div class="pipe">
    <div class="stage"><div class="num">01 / WEARABLE</div><h4>ESP32 + Sensors</h4><p>Reads pulse, oxygen and temperature; formats each reading as JSON.</p></div>
    <div class="arrow">-&gt;</div>
    <div class="stage"><div class="num">02 / TRANSPORT</div><h4>MQTT Broker</h4><p>Carries readings live over the internet on a per-patient topic.</p></div>
    <div class="arrow">-&gt;</div>
    <div class="stage"><div class="num">03 / BACKEND</div><h4>Node.js Server</h4><p>Subscribes, stores time-series data and evaluates alert rules.</p></div>
    <div class="arrow">-&gt;</div>
    <div class="stage"><div class="num">04 / DASHBOARD</div><h4>Doctor's View</h4><p>Receives updates through WebSocket and renders live charts.</p></div>
  </div>
  <h2 style="margin-top:56px">Hardware</h2>
  <div class="grid g3" style="margin-top:18px">
    <div class="panel accent-heart"><div class="ic">MICROCONTROLLER</div><h3>ESP32 WROOM-32</h3><p class="body" style="margin:0">Main controller with built-in Wi-Fi and Bluetooth. Runs the firmware, reads every sensor and publishes over MQTT.</p></div>
    <div class="panel accent-heart"><div class="ic">PULSE / SPO2</div><h3>MAX30102</h3><p class="body" style="margin:0">Optical sensor measuring heart rate and blood-oxygen saturation from the fingertip via red and infrared light.</p></div>
    <div class="panel accent-skin"><div class="ic">SKIN TEMPERATURE</div><h3>DS18B20</h3><p class="body" style="margin:0">Contact digital probe on the OneWire bus, reading temperature directly at the skin surface.</p></div>
    <div class="panel accent-body"><div class="ic">BODY TEMPERATURE / IR</div><h3>MLX90614</h3><p class="body" style="margin:0">Contactless infrared thermometer measuring body temperature without touching the skin - the higher-accuracy reading.</p></div>
    <div class="panel accent-spo2"><div class="ic">DISPLAY</div><h3>OLED SSD1306</h3><p class="body" style="margin:0">On-wrist screen showing the live reading directly on the device.</p></div>
    <div class="panel accent-spo2"><div class="ic">ALERT / CONTROL</div><h3>Buzzer + Button</h3><p class="body" style="margin:0">Local audible alert on the device and an on-device control input.</p></div>
  </div>
  <h2 style="margin-top:56px">Software stack</h2>
  <div class="panel" style="margin-top:18px">
    <table>
      <tr><th>Layer</th><th>Technology</th></tr>
      <tr><td>Device firmware</td><td class="mono">C++ / Arduino framework on ESP32</td></tr>
      <tr><td>Data transport</td><td class="mono">MQTT (lightweight IoT messaging)</td></tr>
      <tr><td>Backend</td><td class="mono">Node.js / Express / mqtt.js</td></tr>
      <tr><td>Real-time link</td><td class="mono">WebSocket via Socket.IO</td></tr>
      <tr><td>Doctor dashboard</td><td class="mono">HTML / Chart.js</td></tr>
    </table>
  </div>
 </div>
</section>

<section class="view" id="view-science">
 <div class="wrap">
  <div class="eyebrow">Clinical Background</div>
  <h2>What the numbers mean</h2>
  <p class="body">Each patient's status is coloured automatically from general adult resting ranges. A reading must stay out of range for a short sustained period before a critical alert fires, to avoid false alarms from movement - and the ranges are configurable per patient.</p>
  <div class="grid g3" style="margin-top:22px">
    <div class="panel accent-heart"><div class="ic">BEATS PER MINUTE</div><h3>Heart Rate</h3><p class="body" style="margin:0">How many times the heart beats each minute. Sustained values that are too high (tachycardia) or too low (bradycardia) can signal distress.</p></div>
    <div class="panel accent-spo2"><div class="ic">PERCENT SATURATION</div><h3>Blood Oxygen / SpO2</h3><p class="body" style="margin:0">The share of haemoglobin carrying oxygen. Below 90% is a warning sign of poor oxygen delivery to the tissues.</p></div>
    <div class="panel accent-body"><div class="ic">DEGREES CELSIUS</div><h3>Body Temperature</h3><p class="body" style="margin:0">Measured two ways - a contact probe at the skin and a contactless infrared reading - to cross-check for fever or hypothermia.</p></div>
  </div>
  <h2 style="margin-top:52px">Alert ranges</h2>
  <div class="panel" style="margin-top:16px">
    <table>
      <tr><th>Vital sign</th><th>Normal</th><th>Warning</th><th>Critical</th></tr>
      <tr><td>Heart rate (bpm)</td><td><span class="tag green">60 - 100</span></td><td><span class="tag yellow">50-59 / 101-120</span></td><td><span class="tag red">&lt;50 / &gt;120</span></td></tr>
      <tr><td>SpO2</td><td><span class="tag green">&ge; 95%</span></td><td><span class="tag yellow">90 - 94%</span></td><td><span class="tag red">&lt; 90%</span></td></tr>
      <tr><td>Temperature (C)</td><td><span class="tag green">36.1 - 37.2</span></td><td><span class="tag yellow">37.3 - 38.0</span></td><td><span class="tag red">&gt;38 / &lt;35</span></td></tr>
    </table>
  </div>
  <div class="callout">
    <b>Educational prototype - not a certified medical device.</b><br>
    These are hobby-grade sensors and are not medically certified. Wrist-based SpO2 is affected by hand movement and is less accurate than a fingertip reading, and wrist temperature differs from core body temperature and needs calibration. The system is presented as an educational monitoring prototype, not a diagnostic tool.
  </div>
 </div>
</section>

<section class="view" id="view-monitor">
 <div class="wrap">
  <div class="dash-head">
    <div>
      <div class="eyebrow" style="margin-bottom:8px">Real-Time Telemetry</div>
      <h2 style="margin:0">Live Monitor</h2>
      <div class="mono" style="color:var(--muted);font-size:13px;margin-top:6px">Patient: Ahmed Mohamed / ID 001 / Age 21</div>
    </div>
    <div class="conn offline" id="conn">Offline</div>
  </div>
  <div class="banner" id="banner">Waiting for data...</div>
  <div class="vcards">
    <div class="vcard" id="hrCard"><div class="label">Heart Rate</div><div class="value"><span id="hr">--</span> <span class="unit">bpm</span></div><div class="normal">NORMAL 60-100</div></div>
    <div class="vcard" id="spo2Card"><div class="label">Blood Oxygen</div><div class="value"><span id="spo2">--</span> <span class="unit">%</span></div><div class="normal">NORMAL &ge; 95%</div></div>
    <div class="vcard info" id="bodyCard"><div class="label">Body Temp / IR</div><div class="value"><span id="tempIR">--</span> <span class="unit">C</span></div><div class="normal">MLX90614 / contactless</div></div>
    <div class="vcard info" id="skinCard"><div class="label">Skin Temp</div><div class="value"><span id="temp">--</span> <span class="unit">C</span></div><div class="normal">DS18B20 / contact</div></div>
  </div>
  <div class="dash-grid">
    <div class="box"><h3>Live Trend</h3><canvas id="chart" height="130"></canvas></div>
    <div class="box"><h3>Alerts Log</h3><div id="alertsList"><div class="no-alerts">No alerts yet</div></div></div>
  </div>
 </div>
</section>

<section class="view" id="view-team">
 <div class="wrap">
  <div class="eyebrow">Graduation Project</div>
  <h2>Team and Supervision</h2>
  <p class="body">Elsewedy University of Technology (SUT) - Internet of Things project.</p>
  <div class="sup">
    <div class="panel accent-spo2"><div class="role">Supervisor</div><div class="name">Dr. Nehal Anees</div></div>
    <div class="panel accent-spo2"><div class="role">Teaching Engineer</div><div class="name">Eng. Rahma Khaled</div></div>
  </div>
  <div class="panel" style="margin-top:18px">
    <table>
      <tr><th>Name</th><th>ID</th><th>Email</th></tr>
      <tr><td>Mahmoud Kamal Ismail</td><td class="mono">230105825</td><td class="mono">mahmoud230105825@sut.edu.eg</td></tr>
      <tr><td>Ahmed Mohamed Ramadan</td><td class="mono">230100617</td><td class="mono">ahmed230100617@sut.edu.eg</td></tr>
      <tr><td>Mohamed Ahmed Mohamed Amin</td><td class="mono">230103370</td><td class="mono">mohamed230103370@sut.edu.eg</td></tr>
      <tr><td>Mamdouh Ramli Qassem</td><td class="mono">230104959</td><td class="mono">Mamdouh230104959@sut.edu.eg</td></tr>
      <tr><td>Ibrahim Mohamed Fawzy</td><td class="mono">230103966</td><td class="mono">ibrahim230103966@sut.edu.eg</td></tr>
    </table>
  </div>
 </div>
</section>

<footer>
  <div class="foot-in">
    <span>VitalStream / Remote Patient Monitoring System</span>
    <span class="mono">Elsewedy University of Technology / IoT Project</span>
  </div>
</footer>

<script>
  const nav = document.getElementById('nav');
  function show(v){
    document.querySelectorAll('.view').forEach(s=>s.classList.remove('active'));
    document.getElementById('view-'+v).classList.add('active');
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.v===v));
    window.scrollTo({top:0,behavior:'instant'});
    if(v==='monitor') ensureChart();
  }
  nav.addEventListener('click', e=>{ if(e.target.dataset.v) show(e.target.dataset.v); });
  document.querySelectorAll('[data-goto]').forEach(el=>el.addEventListener('click',()=>show(el.dataset.goto)));

  const socket = io();
  let lastDataTime = 0;
  const buffer = [];
  let chart = null;

  function timeStr(t){const d=new Date(t);return [d.getHours(),d.getMinutes(),d.getSeconds()].map(x=>(''+x).padStart(2,'0')).join(':');}
  function hrColor(v){if(v===0)return'';if(v>=60&&v<=100)return'green';if((v>=50&&v<60)||(v>100&&v<=120))return'yellow';return'red';}
  function spo2Color(v){if(v===0)return'';if(v>=95)return'green';if(v>=90)return'yellow';return'red';}
  function tempColor(v){if(v===0)return'';if(v>=36.1&&v<=37.2)return'green';if(v>37.2&&v<=38)return'yellow';return'red';}
  function worst(c){if(c.includes('red'))return'red';if(c.includes('yellow'))return'yellow';if(c.includes('green'))return'green';return'';}

  function setCard(id,cardId,val,fn){
    document.getElementById(id).textContent=(val===0?'--':val);
    document.getElementById(cardId).className='vcard '+fn(val);
  }

  function ensureChart(){
    if(chart){chart.resize();return;}
    const ctx=document.getElementById('chart');
    chart=new Chart(ctx,{type:'line',
      data:{labels:buffer.map(b=>timeStr(b.t)),datasets:[
        {label:'Heart Rate',data:buffer.map(b=>b.hr),borderColor:'#FF5B6E',tension:.35,pointRadius:0,borderWidth:2},
        {label:'SpO2',data:buffer.map(b=>b.spo2),borderColor:'#31CFE0',tension:.35,pointRadius:0,borderWidth:2},
        {label:'Body C',data:buffer.map(b=>b.tempIR),borderColor:'#FF9F5A',tension:.35,pointRadius:0,borderWidth:2},
        {label:'Skin C',data:buffer.map(b=>b.temp),borderColor:'#F5B841',tension:.35,pointRadius:0,borderWidth:2}
      ]},
      options:{responsive:true,animation:false,
        plugins:{legend:{labels:{color:'#c3cbdb',font:{family:'IBM Plex Sans'},usePointStyle:true,pointStyle:'line'}}},
        scales:{x:{ticks:{color:'#5d6a83',font:{family:'IBM Plex Mono',size:10},maxTicksLimit:8},grid:{color:'#1b2438'}},
                y:{ticks:{color:'#5d6a83',font:{family:'IBM Plex Mono',size:10}},grid:{color:'#1b2438'}}}}
    });
  }

  function pushChart(d){
    buffer.push({t:d.time,hr:d.hr,spo2:d.spo2,temp:d.temp,tempIR:d.tempIR});
    if(buffer.length>40) buffer.shift();
    if(chart){
      chart.data.labels=buffer.map(b=>timeStr(b.t));
      chart.data.datasets[0].data=buffer.map(b=>b.hr);
      chart.data.datasets[1].data=buffer.map(b=>b.spo2);
      chart.data.datasets[2].data=buffer.map(b=>b.tempIR);
      chart.data.datasets[3].data=buffer.map(b=>b.temp);
      chart.update();
    }
  }

  socket.on('vitals',d=>{
    lastDataTime=Date.now();
    setCard('hr','hrCard',d.hr,hrColor);
    setCard('spo2','spo2Card',d.spo2,spo2Color);
    document.getElementById('tempIR').textContent=(d.tempIR?d.tempIR:'--');
    document.getElementById('temp').textContent=(d.temp?d.temp:'--');
    const banner=document.getElementById('banner');
    const any=(d.hr||d.spo2||d.tempIR);
    if(!any){banner.className='banner';banner.textContent='No finger detected';}
    else{
      const w=worst([hrColor(d.hr),spo2Color(d.spo2),tempColor(d.tempIR)]);
      banner.className='banner '+w;
      banner.textContent = w==='green'?'STABLE':w==='yellow'?'WARNING':w==='red'?'CRITICAL':'Monitoring...';
    }
    pushChart(d);
  });

  socket.on('history',h=>{ h.forEach(d=>buffer.push({t:d.time,hr:d.hr,spo2:d.spo2,temp:d.temp,tempIR:d.tempIR}));
    if(chart){ensureChart();chart.update();} });

  socket.on('newAlerts',list=>{
    const box=document.getElementById('alertsList');
    if(!list.length){box.innerHTML='<div class="no-alerts">No alerts yet</div>';return;}
    box.innerHTML=list.slice(0,18).map(a=>'<div class="alert-item '+a.level+'"><div>'+a.type+': <b>'+a.value+'</b></div><div class="alert-time">'+timeStr(a.time)+'</div></div>').join('');
  });

  setInterval(()=>{
    const c=document.getElementById('conn');
    if(lastDataTime>0 && Date.now()-lastDataTime<8000){c.className='conn online';c.textContent='Online';}
    else{c.className='conn offline';c.textContent='Offline';
      if(lastDataTime>0){const b=document.getElementById('banner');b.className='banner';b.textContent='Patient disconnected';}}
  },1000);
</script>
</body>
</html>
`;