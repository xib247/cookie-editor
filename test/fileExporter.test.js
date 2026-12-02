import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';

import sinon from 'sinon';

import { FileExporter } from '../interface/lib/fileExporter.js';

afterEach(() => {
  sinon.restore();
});

test('FileExporter.normalizeDir - reduces an absolute path to Downloads-relative', () => {
  assert.equal(
    FileExporter.normalizeDir('/storage/emulated/0/Downloads/cookies/replit/'),
    'cookies/replit'
  );
  assert.equal(
    FileExporter.normalizeDir('/storage/emulated/0/Download/cookies/x'),
    'cookies/x'
  );
  assert.equal(
    FileExporter.normalizeDir('Downloads/cookies/replit'),
    'cookies/replit'
  );
  assert.equal(FileExporter.normalizeDir('/cookies/replit/'), 'cookies/replit');
  assert.equal(FileExporter.normalizeDir('cookies//replit'), 'cookies/replit');
  assert.equal(FileExporter.normalizeDir('cookies\\replit'), 'cookies/replit');
  assert.equal(FileExporter.normalizeDir(''), '');
  assert.equal(FileExporter.normalizeDir(null), '');
});

test('FileExporter.sanitizeFilename - strips illegal characters', () => {
  assert.equal(FileExporter.sanitizeFilename('repl'), 'repl');
  assert.equal(FileExporter.sanitizeFilename('my:acc*ount?'), 'myaccount');
  assert.equal(FileExporter.sanitizeFilename('  x  '), 'x');
  assert.equal(FileExporter.sanitizeFilename(''), 'cookies');
  assert.equal(FileExporter.sanitizeFilename('///'), 'cookies');
});

test('FileExporter.normalizeExt - lowercases, strips dot, defaults to json', () => {
  assert.equal(FileExporter.normalizeExt('json'), 'json');
  assert.equal(FileExporter.normalizeExt('JSON'), 'json');
  assert.equal(FileExporter.normalizeExt('.txt'), 'txt');
  assert.equal(FileExporter.normalizeExt(''), 'json');
  assert.equal(FileExporter.normalizeExt(null), 'json');
});

test('FileExporter.buildRelativePath - joins dir, name and extension', () => {
  assert.equal(
    FileExporter.buildRelativePath('cookies/replit', 'repl', 'json'),
    'cookies/replit/repl.json'
  );
  assert.equal(FileExporter.buildRelativePath('', 'x', 'txt'), 'x.txt');
  assert.equal(
    FileExporter.buildRelativePath(
      '/storage/emulated/0/Downloads/cookies/x/',
      'x',
      'txt'
    ),
    'cookies/x/x.txt'
  );
});

test('FileExporter.suffixedName - inserts -N before the extension', () => {
  assert.equal(FileExporter.suffixedName('repl', 'json', 0), 'repl.json');
  assert.equal(FileExporter.suffixedName('repl', 'json', 1), 'repl-1.json');
  assert.equal(FileExporter.suffixedName('x', 'txt', 2), 'x-2.txt');
});

test('FileExporter.pathExists - matches downloads by relative path', async () => {
  const downloadsApi = {
    search: sinon
      .stub()
      .resolves([
        { filename: '/home/user/Downloads/cookies/replit/repl.json' },
        { filename: 'C:\\Users\\user\\Downloads\\cookies\\x\\x.txt' },
        { filename: '/home/user/Downloads/other.json' },
      ]),
  };

  assert.equal(
    await FileExporter.pathExists(downloadsApi, 'cookies/replit/repl.json'),
    true
  );
  assert.equal(
    await FileExporter.pathExists(downloadsApi, 'cookies/x/x.txt'),
    true
  );
  assert.equal(
    await FileExporter.pathExists(downloadsApi, 'cookies/replit/repl-1.json'),
    false
  );
  assert.equal(await FileExporter.pathExists(downloadsApi, 'other.json'), true);
  assert.equal(
    await FileExporter.pathExists(downloadsApi, 'missing.json'),
    false
  );
});

test('FileExporter.pathExists - returns false without a search API', async () => {
  assert.equal(await FileExporter.pathExists({}, 'repl.json'), false);
  assert.equal(await FileExporter.pathExists(null, 'repl.json'), false);
});

test('FileExporter.findFreePath - returns the base path when free', async () => {
  const downloadsApi = { search: sinon.stub().resolves([]) };
  assert.equal(
    await FileExporter.findFreePath(
      downloadsApi,
      'cookies/replit',
      'repl',
      'json'
    ),
    'cookies/replit/repl.json'
  );
});

test('FileExporter.findFreePath - appends -N while the name is taken', async () => {
  const downloadsApi = {
    search: sinon.stub().callsFake(async ({ filename }) => {
      if (filename === 'repl.json') {
        return [{ filename: '/home/user/Downloads/cookies/replit/repl.json' }];
      }
      if (filename === 'repl-1.json') {
        return [
          { filename: '/home/user/Downloads/cookies/replit/repl-1.json' },
        ];
      }
      return [];
    }),
  };
  assert.equal(
    await FileExporter.findFreePath(
      downloadsApi,
      'cookies/replit',
      'repl',
      'json'
    ),
    'cookies/replit/repl-2.json'
  );
});

test('FileExporter.save - shows the save dialog when askLocation is on', async () => {
  const downloadsApi = {
    search: sinon.stub().callsFake(async query => {
      if (query.id !== undefined) {
        return [{ id: 9, state: 'complete' }];
      }
      return [];
    }),
    download: sinon.stub().resolves(9),
  };
  sinon.stub(URL, 'createObjectURL').returns('blob:mock');
  sinon.stub(URL, 'revokeObjectURL');

  await FileExporter.save(
    downloadsApi,
    'content',
    'cookies/replit',
    'repl',
    'json',
    undefined,
    { askLocation: true }
  );

  assert.equal(downloadsApi.download.calledOnce, true);
  const options = downloadsApi.download.firstCall.args[0];
  assert.equal(options.saveAs, true);
  assert.equal(options.filename, 'cookies/replit/repl.json');
});

test('FileExporter.save - downloads the free path and never overwrites', async () => {
  const downloadsApi = {
    search: sinon.stub().callsFake(async query => {
      if (query.id !== undefined) {
        return [{ id: 42, state: 'complete' }];
      }
      return [{ filename: '/home/user/Downloads/cookies/replit/repl.json' }];
    }),
    download: sinon.stub().resolves(42),
  };
  const createObjectURL = sinon
    .stub(URL, 'createObjectURL')
    .returns('blob:mock');
  const revokeObjectURL = sinon.stub(URL, 'revokeObjectURL');

  const savedPath = await FileExporter.save(
    downloadsApi,
    '[{"name":"a"}]',
    'cookies/replit',
    'repl',
    'json'
  );

  assert.equal(savedPath, 'cookies/replit/repl-1.json');
  assert.equal(downloadsApi.download.calledOnce, true);
  const options = downloadsApi.download.firstCall.args[0];
  assert.equal(options.url, 'blob:mock');
  assert.equal(options.filename, 'cookies/replit/repl-1.json');
  assert.equal(options.conflictAction, 'uniquify');
  assert.equal(options.saveAs, false);
  assert.equal(createObjectURL.calledOnce, true);
  assert.equal(revokeObjectURL.calledOnceWith('blob:mock'), true);
});

test('FileExporter.save - reports progress steps to the callback', async () => {
  const steps = [];
  const downloadsApi = {
    search: sinon.stub().callsFake(async query => {
      if (query.id !== undefined) {
        return [{ id: 42, state: 'complete' }];
      }
      return [];
    }),
    download: sinon.stub().resolves(42),
  };
  sinon.stub(URL, 'createObjectURL').returns('blob:mock');
  sinon.stub(URL, 'revokeObjectURL');

  await FileExporter.save(
    downloadsApi,
    'content',
    'cookies/replit',
    'repl',
    'json',
    line => steps.push(line)
  );

  assert.ok(
    steps.some(line => line.includes('Step 3/5: free name is')),
    `expected a step 3 line, got: ${steps.join(' | ')}`
  );
  assert.ok(
    steps.some(line => line.includes('Step 4/5: download started')),
    `expected a step 4 line, got: ${steps.join(' | ')}`
  );
  assert.ok(
    steps.some(line => line.includes('Step 5/5: download completed.')),
    `expected a step 5 line, got: ${steps.join(' | ')}`
  );
});

test('FileExporter.save - throws when the download is interrupted', async () => {
  const downloadsApi = {
    search: sinon.stub().callsFake(async query => {
      if (query.id !== undefined) {
        return [{ id: 42, state: 'interrupted', error: 'FILE_ACCESS_DENIED' }];
      }
      return [];
    }),
    download: sinon.stub().resolves(42),
  };
  sinon.stub(URL, 'createObjectURL').returns('blob:mock');
  sinon.stub(URL, 'revokeObjectURL');

  await assert.rejects(
    FileExporter.save(downloadsApi, 'content', '', 'repl', 'json'),
    { message: 'Download interrupted: FILE_ACCESS_DENIED.' }
  );
});

test('FileExporter.waitForCompletion - resolves when the download completes', async () => {
  const downloadsApi = {
    search: sinon
      .stub()
      .onFirstCall()
      .resolves([{ id: 7, state: 'in_progress' }])
      .onSecondCall()
      .resolves([{ id: 7, state: 'complete' }]),
  };
  await FileExporter.waitForCompletion(downloadsApi, 7);
  assert.equal(downloadsApi.search.callCount, 2);
});

test('FileExporter.waitForCompletion - throws when the download is interrupted', async () => {
  const downloadsApi = {
    search: sinon
      .stub()
      .resolves([{ id: 7, state: 'interrupted', error: 'FILE_TOO_LARGE' }]),
  };
  await assert.rejects(FileExporter.waitForCompletion(downloadsApi, 7), {
    message: 'Download interrupted: FILE_TOO_LARGE.',
  });
});

test('FileExporter.waitForCompletion - returns at once without a search API', async () => {
  await FileExporter.waitForCompletion({}, 7);
  await FileExporter.waitForCompletion(null, 7);
});

test('FileExporter.save - throws when the downloads API is missing', async () => {
  await assert.rejects(FileExporter.save({}, 'content', '', 'repl', 'json'), {
    message: 'The downloads API is not available in this browser.',
  });
});
