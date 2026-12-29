// Keeps the tab audible and sends its samples to the widget: 47811 is the desktop app, 47812 VS Code
const PORTS = [47811, 47812];
const busy = new Set();

function send(samples) {
  for (const port of PORTS) {
    if (busy.has(port)) continue; // nobody there or too slow: drop, never queue
    busy.add(port);
    fetch(`http://127.0.0.1:${port}/pcm?rate=48000`, { method: 'POST', body: samples })
      .catch(() => {})
      .finally(() => busy.delete(port));
  }
}

chrome.runtime.onMessage.addListener((m) => {
  if (m.type !== 'listen') return;
  listen(m.streamId).catch((e) => {
    console.error('Звук вкладки не открылся:', e.message);
    chrome.runtime.sendMessage({ type: 'ended' });
  });
});

async function listen(streamId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
  });
  const context = new AudioContext({ sampleRate: 48000 });
  const source = context.createMediaStreamSource(stream);
  source.connect(context.destination); // capturing mutes the tab, so play it back
  await context.audioWorklet.addModule('worklet.js');
  const tap = new AudioWorkletNode(context, 'tap', { numberOfOutputs: 0 });
  source.connect(tap);
  tap.port.onmessage = (e) => send(e.data);
  stream.getAudioTracks()[0].onended = () => chrome.runtime.sendMessage({ type: 'ended' });
  await context.resume();
}
