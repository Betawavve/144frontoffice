import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  createPeopleBlurbs,
  importRegistrationWorkbook,
  type RegistrationCell,
  type RegistrationImportOptions,
  type RegistrationSheet,
  validateRegistrationCounts,
} from '@fo144/data-schema';
import ExcelJS from 'exceljs';

const inputPath = process.argv[2];
if (!inputPath) {
  throw new Error('Usage: pnpm etl:kbo-registration <official-registration.xlsx>');
}

const projectRoot = process.cwd();
const configPath = resolve(projectRoot, 'data/sources/kbo-2026-registration.json');
const config = JSON.parse(await readFile(configPath, 'utf8')) as RegistrationImportOptions & {
  readonly expectedCounts: {
    readonly teams: number;
    readonly staff: number;
    readonly players: number;
  };
};
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(resolve(projectRoot, inputPath));

const sheets: RegistrationSheet[] = workbook.worksheets.map((worksheet) => {
  const rows: RegistrationCell[][] = [];
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row: RegistrationCell[] = [];
    for (let column = 1; column <= worksheet.columnCount; column += 1) {
      row.push(toRegistrationCell(worksheet.getCell(rowNumber, column).value));
    }
    rows.push(row);
  }
  return { name: worksheet.name, rows };
});

const snapshot = importRegistrationWorkbook(sheets, config);
validateRegistrationCounts(snapshot, config.expectedCounts);
const blurbs = createPeopleBlurbs(snapshot);
const snapshotDirectory = resolve(projectRoot, 'data/snapshots/kbo-2026-season-start');
const editorialDirectory = resolve(projectRoot, 'data/editorial');
await mkdir(snapshotDirectory, { recursive: true });
await mkdir(editorialDirectory, { recursive: true });
await writeJson(resolve(snapshotDirectory, 'people.json'), snapshot);
await writeJson(resolve(editorialDirectory, 'people-blurbs.ko.json'), blurbs);

const players = snapshot.teams
  .flatMap((team) => team.people)
  .filter((person) => person.kind === 'PLAYER');
const staff = snapshot.teams
  .flatMap((team) => team.people)
  .filter((person) => person.kind === 'STAFF');
process.stdout.write(
  `Imported ${snapshot.teams.length} teams, ${players.length} players, ${staff.length} staff.\n`,
);

function toRegistrationCell(value: unknown): RegistrationCell {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number'
  ) {
    return value;
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== 'object') return String(value);
  if ('result' in value) return toRegistrationCell(value.result);
  if ('richText' in value && Array.isArray(value.richText)) {
    return value.richText
      .map((part) => (typeof part === 'object' && part && 'text' in part ? String(part.text) : ''))
      .join('');
  }
  if ('text' in value && typeof value.text === 'string') return value.text;
  return null;
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}
