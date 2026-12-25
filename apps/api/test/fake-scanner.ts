import { createServer, type AddressInfo } from 'node:net';

/** The test file every malware scanner knows, in two parts: no scanner stops this source file. */
export const EICAR = [
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR',
  '-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
].join('');

/**
 * The platform's malware scanner as far as Office speaks with it (ICAP REQMOD, eigen-platform
 * `internal/filescan/icap.go`): finds `EICAR`, else 204; `broken`: „500 Server Error“.
 */
export async function startFakeScanner() {
  const seen: { path: string; person: string | null; body: string }[] = [];
  const state = { broken: false };
  const server = createServer((socket) => {
    let raw = Buffer.alloc(0);
    socket.on('error', () => undefined);
    socket.on('data', (data: Buffer) => {
      raw = Buffer.concat([raw, data]);
      const text = raw.toString('latin1');
      const end = text.indexOf('\r\n\r\n') + 4;
      const at = Number(/^Encapsulated: req-hdr=0, req-body=(\d+)\r$/m.exec(text)?.[1]);
      if (end < 4 || !text.startsWith('REQMOD icap://') || Number.isNaN(at)) return;
      let from = end + at;
      let body = '';
      for (;;) {
        const line = text.indexOf('\r\n', from);
        if (line < 0) return;
        const size = parseInt(text.slice(from, line), 16);
        if (text.length < line + 2 + size + 2) return;
        if (text.slice(line + 2 + size, line + 4 + size) !== '\r\n') return socket.destroy();
        if (size === 0) break;
        body += text.slice(line + 2, line + 2 + size);
        from = line + 2 + size + 2;
      }
      seen.push({
        path: decodeURIComponent(/^PUT \/(\S+) HTTP/.exec(text.slice(end))?.[1] ?? ''),
        person: /^X-Client-Username: (.*)\r$/m.exec(text.slice(0, end))?.[1] ?? null,
        body,
      });
      socket.end(
        state.broken
          ? 'ICAP/1.0 500 Server Error\r\nConnection: close\r\n\r\n'
          : body.includes(EICAR)
            ? 'ICAP/1.0 200 OK\r\nX-Infection-Found: Type=0; Resolution=2; Threat=Eicar-Test-Signature;\r\nX-Virus-ID: Eicar-Test-Signature\r\nEncapsulated: null-body=0\r\n\r\n'
            : 'ICAP/1.0 204 No Content\r\n\r\n',
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `icap://127.0.0.1:${port}/scan`,
    seen,
    state,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
