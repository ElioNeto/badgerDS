// Varredura de termos proibidos. A lista fica FORA do repositorio (TERMS_FILE).
// Nunca devolve nem imprime o termo ou o trecho: so passou/falhou e contagem.
// count = numero de linhas com ao menos um termo (comparacao sem diferenca de caixa).
// Qualquer erro de leitura (caminho ausente, ilegivel) faz a varredura FALHAR.
// Nunca segue link simbolico (nem junction do Windows): o link e lido como o proprio texto do alvo
// (readlink), nunca o conteudo do alvo. Arquivo especial (FIFO, socket, dispositivo) nunca e aberto.
import { execFile } from 'node:child_process';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { join, relative, isAbsolute, sep } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const SKIP_DIRS = new Set(['.git', 'node_modules', '.tools', '.turbo']);

class ReadFailure extends Error {}

function loadTerms(termsFile) {
  if (!termsFile) return null;
  try {
    const terms = readFileSync(termsFile, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l && !l.startsWith('#'));
    return terms.length ? terms : null; // lista vazia nao conta como varredura valida
  } catch {
    return null;
  }
}

/** True se a lista (caminho real, seguindo links) esta dentro de algum dos diretorios. */
export function termsFileInside(termsFile, dirs) {
  let real;
  try {
    real = realpathSync(termsFile);
  } catch {
    return false;
  }
  return dirs.some((d) => {
    let rd;
    try {
      rd = realpathSync(d);
    } catch {
      return false;
    }
    const rel = relative(rd, real);
    // fora = relativo exatamente '..', comecando com '..' + separador, ou absoluto (outra unidade)
    const outsideRel = rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
    return !outsideRel;
  });
}

// Abertura so de leitura, sem seguir link no ultimo componente e sem bloquear (FIFO) onde o sistema
// oferece as flags; o arquivo aberto ainda e conferido como regular (troca entre lstat e open).
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

/** @returns {Buffer} conteudo de um arquivo regular; ReadFailure em qualquer outra coisa */
function readRegular(file) {
  let fd;
  try {
    fd = openSync(file, OPEN_FLAGS);
  } catch {
    throw new ReadFailure();
  }
  try {
    if (!fstatSync(fd).isFile()) throw new ReadFailure();
    return readFileSync(fd);
  } catch {
    throw new ReadFailure();
  } finally {
    closeSync(fd);
  }
}

/**
 * Percorre sem seguir links: devolve arquivos regulares e links (como link); ignora arquivos especiais.
 * @param {string} path
 * @returns {Generator<{kind: 'file' | 'link', path: string}>}
 */
function* walk(path) {
  let st;
  try {
    st = lstatSync(path);
  } catch {
    throw new ReadFailure();
  }
  if (st.isSymbolicLink()) {
    yield { kind: 'link', path };
  } else if (st.isDirectory()) {
    let names;
    try {
      names = readdirSync(path);
    } catch {
      throw new ReadFailure();
    }
    for (const name of names) {
      if (!SKIP_DIRS.has(name)) yield* walk(join(path, name));
    }
  } else if (st.isFile()) {
    yield { kind: 'file', path };
  }
  // FIFO, socket, dispositivo: nunca abertos
}

function countLines(text, terms) {
  let n = 0;
  for (const line of text.split('\n')) {
    const l = line.toLowerCase();
    if (terms.some((t) => l.includes(t))) n += 1;
  }
  return n;
}

/**
 * @param {string[]} paths arquivos ou diretorios
 * @param {string | undefined} termsFile lista de termos fora do repositorio
 * @returns {Promise<{pass: boolean, count: number}>}
 */
export async function scan(paths, termsFile) {
  const terms = loadTerms(termsFile);
  if (!terms) return { pass: false, count: 0 };
  let count = 0;
  try {
    for (const p of paths) {
      for (const entry of walk(p)) {
        if (entry.kind === 'link') {
          let target;
          try {
            target = readlinkSync(entry.path);
          } catch {
            throw new ReadFailure();
          }
          count += countLines(target, terms);
          continue;
        }
        const buf = readRegular(entry.path);
        if (buf.includes(0)) continue; // binario
        count += countLines(buf.toString('utf8'), terms);
      }
    }
  } catch (e) {
    if (e instanceof ReadFailure) return { pass: false, count };
    throw e;
  }
  return { pass: count === 0, count };
}

/**
 * Varre mensagens, autores e diffs dos commits de um intervalo. `-m` inclui, para cada commit
 * de merge, o diff contra cada pai, entao o conteudo introduzido na resolucao de conflito e coberto.
 * `range` pode ter varios argumentos de revisao separados por espaco (ex.: `<sha> --not --remotes=origin`).
 */
export async function scanRange(range, termsFile, opts = {}) {
  const terms = loadTerms(termsFile);
  if (!terms) return { pass: false, count: 0 };
  const revs = String(range).split(/\s+/).filter(Boolean);
  try {
    const { stdout } = await run('git', ['log', '-m', '-p', '--no-color', '--format=fuller', ...revs], {
      cwd: opts.cwd ?? process.cwd(),
      maxBuffer: 1024 * 1024 * 1024,
    });
    const count = countLines(stdout, terms);
    return { pass: count === 0, count };
  } catch {
    return { pass: false, count: 0 };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const paths = [];
  const outside = [];
  let termsFile = process.env.TERMS_FILE || undefined;
  let range;
  let cwd;
  for (let i = 0; i < args.length; i += 2) {
    const [k, v] = [args[i], args[i + 1]];
    if (k === '--terms-file') termsFile = v;
    else if (k === '--path') paths.push(v);
    else if (k === '--range') range = v;
    else if (k === '--cwd') cwd = v;
    else if (k === '--outside-of') outside.push(v);
    else {
      console.error('argumento desconhecido');
      process.exit(2);
    }
  }
  if (termsFile && outside.length && termsFileInside(termsFile, outside)) {
    console.log('FAIL count=0');
    console.error('a lista de termos esta dentro do repositorio; mantenha-a fora dele');
    process.exit(1);
  }
  const parts = [];
  if (paths.length) parts.push(await scan(paths, termsFile));
  if (range) parts.push(await scanRange(range, termsFile, { cwd }));
  if (!parts.length) parts.push(await scan([], termsFile));
  const pass = parts.every((r) => r.pass);
  const count = parts.reduce((s, r) => s + r.count, 0);
  console.log(`${pass ? 'PASS' : 'FAIL'} count=${count}`);
  process.exit(pass ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(() => {
    console.log('FAIL count=0');
    process.exit(1);
  });
}
