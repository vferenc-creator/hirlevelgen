// Hamis FTP-szerver a felületi tesztekhez: csak a 127.0.0.1-en, titkosítás nélkül, a memóriában tárolt
// fájlokkal, és csak azokkal a parancsokkal, amelyeket a program használ (passzív mód, LIST, MKD, STOR).
'use strict';
const net = require('net');
const path = require('path').posix;

const USER = 'teszt';
const PASS = 'kitalalt-jelszo'; // kitalált

function startFtp() {
  const state = {
    files: new Map(), // teljes út → Buffer
    dirs: new Set(['/']),
    stored: [], // a feltöltések sorrendben
    logins: 0,
    denyStor: null, // RegExp: ezeket a fájlokat a szerver visszautasítja (550)
  };
  const sockets = new Set();
  const track = s => { sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => {}); };
  const server = net.createServer(sock => {
    track(sock);
    let user = '', logged = false, data = null, buf = '';
    const say = l => sock.write(l + '\r\n');
    const closeData = () => { if (data) { data.server.close(); data = null; } };
    // az adatkapcsolat: a kliens a parancs előtt is, után is csatlakozhat
    const withData = fn => {
      if (!data) return say('425 Use EPSV first');
      const d = data;
      data = null;
      say('150 Opening data connection');
      d.conn.then(c => { d.server.close(); fn(c); });
    };
    const passive = reply => {
      closeData();
      let ok;
      const conn = new Promise(r => { ok = r; });
      const srv = net.createServer(c => { track(c); ok(c); });
      srv.listen(0, '127.0.0.1', () => { data = { server: srv, conn }; reply(srv.address().port); });
    };
    const list = dir => {
      const out = [];
      const name = p => path.basename(p);
      for (const d of state.dirs) if (d !== '/' && path.dirname(d) === dir) out.push(`drwxr-xr-x 1 ftp ftp 0 Jan 01 2026 ${name(d)}`);
      for (const [f, b] of state.files) if (path.dirname(f) === dir) out.push(`-rw-r--r-- 1 ftp ftp ${b.length} Jan 01 2026 ${name(f)}`);
      return out.map(l => l + '\r\n').join('');
    };
    const run = line => {
      const [, cmd, arg] = line.match(/^(\S+)\s?(.*)$/) || [null, '', ''];
      const c = cmd.toUpperCase();
      if (c === 'USER') { user = arg; return say('331 Password required'); }
      if (c === 'PASS') {
        logged = user === USER && arg === PASS;
        if (logged) state.logins++;
        return say(logged ? '230 Logged in' : '530 Login incorrect');
      }
      if (c === 'QUIT') { say('221 Bye'); return sock.end(); }
      if (c === 'FEAT') return say('211-Features:\r\n UTF8\r\n211 End');
      if (c === 'AUTH') return say('502 Not implemented');
      if (!logged) return say('530 Not logged in');
      if (c === 'OPTS' || c === 'TYPE') return say('200 OK');
      if (c === 'EPSV') return passive(p => say(`229 Entering Extended Passive Mode (|||${p}|)`));
      if (c === 'PASV') return passive(p => say(`227 Entering Passive Mode (127,0,0,1,${p >> 8},${p & 255})`));
      if (c === 'LIST') {
        const dir = path.join('/', arg.replace(/^-\S+\s*/, '') || '/').replace(/(.)\/$/, '$1');
        if (!state.dirs.has(dir)) { closeData(); return say('550 No such directory'); }
        return withData(d => { d.end(list(dir)); d.on('close', () => say('226 Transfer complete')); d.resume(); });
      }
      if (c === 'MKD') {
        const dir = path.join('/', arg);
        if (!state.dirs.has(path.dirname(dir))) return say('550 Parent does not exist');
        state.dirs.add(dir);
        return say(`257 "${dir}" created`);
      }
      if (c === 'STOR') {
        const f = path.join('/', arg);
        if (!state.dirs.has(path.dirname(f)) || (state.denyStor && state.denyStor.test(f))) { closeData(); return say('550 Permission denied'); }
        return withData(d => {
          const parts = [];
          d.on('data', x => parts.push(x));
          d.on('end', () => { state.files.set(f, Buffer.concat(parts)); state.stored.push(f); d.end(); say('226 Transfer complete'); });
        });
      }
      say('502 Not implemented');
    };
    sock.on('data', d => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); run(l); }
    });
    sock.on('close', closeData);
    say('220 UI-teszt FTP');
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
    server, state, port: server.address().port,
    close: () => new Promise(r => { sockets.forEach(s => s.destroy()); server.close(r); }),
  })));
}

module.exports = { startFtp, USER, PASS };
