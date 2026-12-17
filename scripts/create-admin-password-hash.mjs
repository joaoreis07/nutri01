import { emitKeypressEvents } from 'node:readline';
import { createPasswordHash } from '../netlify/functions/_shared/security.js';

if (!process.stdin.isTTY || !process.stdin.setRawMode) {
  console.error('Execute este script em um terminal interativo.');
  process.exit(1);
}

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    process.stdout.write(prompt);
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let value = '';
    const onKey = (character, key = {}) => {
      if (key.ctrl && key.name === 'c') {
        cleanup();
        reject(new Error('Cancelado.'));
      } else if (key.name === 'return' || key.name === 'enter') {
        cleanup();
        resolve(value);
      } else if (key.name === 'backspace') {
        value = value.slice(0, -1);
      } else if (!key.ctrl && !key.meta && character) {
        value += character;
      }
    };
    function cleanup() {
      process.stdin.off('keypress', onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
    }
    process.stdin.on('keypress', onKey);
  });
}

try {
  const first = await readHidden('Nova senha administrativa (mínimo 14 caracteres): ');
  const second = await readHidden('Repita a senha: ');
  if (first.length < 14 || first !== second) throw new Error('Senha curta ou confirmações diferentes.');
  console.log(await createPasswordHash(first));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
