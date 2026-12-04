// Funções do instalador (deploy/instalar.sh), carregadas sem rodar a instalação (SINQFY_SO_FUNCOES=1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../deploy/instalar.sh', import.meta.url)).replace(/\\/g, '/');
// O valor vai por variável de ambiente (no Windows, quebra de linha em argumento se perde), nunca dentro do código do bash.
const sh = (fn, arg = '') => spawnSync('bash', ['-c', `source "$1"; ${fn} "$ARG"`, 'bash', script], { encoding: 'utf8', env: { ...process.env, SINQFY_SO_FUNCOES: '1', ARG: arg } });
const temBash = !sh('true').error;

test('instalar.sh: IP, sslip.io, domínio, e-mail e senha', t => {
  if (!temBash) return t.skip('bash não encontrado');
  const ok = fn => arg => sh(fn, arg).status === 0;
  const out = (fn, arg) => sh(fn, arg).stdout;

  for (const ip of ['1.2.3.4', '203.0.113.255']) assert.ok(ok('valid_ipv4')(ip), ip);
  for (const ip of ['256.1.1.1', '1.2.3', 'a.b.c.d', '']) assert.ok(!ok('valid_ipv4')(ip), ip);
  assert.equal(out('sslip_domain', '203.0.113.7'), '203-0-113-7.sslip.io');

  assert.equal(out('clean_domain', 'HTTPS://App.Ex.com/x'), 'app.ex.com');
  assert.equal(out('clean_domain', 'http://painel.exemplo.com.br/'), 'painel.exemplo.com.br');
  assert.equal(out('clean_domain', 'App.Ex.com'), 'app.ex.com');
  assert.ok(ok('valid_domain')('app.ex.com'));
  for (const d of ['app ex.com', 'app.ex.com:8443', 'https:', 'a;b']) assert.ok(!ok('valid_domain')(d), d);

  assert.ok(ok('valid_email')('voce@email.com'));
  for (const e of ['voce @email.com', 'voce@email.com\nX=1', 'sem-arroba.com']) assert.ok(!ok('valid_email')(e), e);

  assert.ok(ok('valid_pass_chars')('Senha-forte_2026!'));
  for (const p of ['a$b', 'a#b', "a'b", 'a"b', 'a\\b', 'a b', 'a\nb']) assert.ok(!ok('valid_pass_chars')(p), JSON.stringify(p));
});
