// Runs one JavaScript expression inside the app's window (emulator only) and prints the result.
const [expression] = process.argv.slice(2);
const pages = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = pages.find((p) => p.type === 'page');
if (!page) throw new Error('No app window found');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
const answer = new Promise((ok) => (ws.onmessage = (m) => JSON.parse(m.data).id === 1 && ok(JSON.parse(m.data))));
ws.send(
  JSON.stringify({
    id: 1,
    method: 'Runtime.evaluate',
    params: { expression, awaitPromise: true, returnByValue: true, userGesture: true },
  }),
);
const timeout = setTimeout(() => (console.log('TIMEOUT'), process.exit(1)), 60_000);
const { result } = await answer;
clearTimeout(timeout);
console.log(result.exceptionDetails ? `ERROR ${JSON.stringify(result.exceptionDetails).slice(0, 400)}` : result.result.value);
ws.close();
