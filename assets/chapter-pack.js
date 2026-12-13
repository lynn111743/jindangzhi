(function () {
  'use strict';

  const MEMORY_LIMIT = 192 * 1024 * 1024;
  const TEMP_DIRECTORY = 'chapter-downloads';
  const TEMP_AGE = 24 * 60 * 60 * 1000;
  const ZIP_TYPE = 'application/zip';

  async function temporaryFile() {
    if (!navigator.storage?.getDirectory) return null;
    try {
      const root = await navigator.storage.getDirectory();
      const directory = await root.getDirectoryHandle(TEMP_DIRECTORY, { create: true });
      const now = Date.now();
      for await (const [name] of directory.entries()) {
        const match = /^(\d+)-[a-z0-9]+\.zip$/.exec(name);
        if (match && now - Number(match[1]) > TEMP_AGE) {
          await directory.removeEntry(name).catch(() => {});
        }
      }
      const name = now + '-' + Math.random().toString(36).slice(2) + '.zip';
      const handle = await directory.getFileHandle(name, { create: true });
      const remove = () => directory.removeEntry(name).catch(() => {});
      try {
        return { stream: await handle.createWritable(), file: () => handle.getFile(), remove };
      } catch {
        await remove();
        return null;
      }
    } catch {
      return null;
    }
  }

  function downloadDialog(title) {
    const dialog = document.createElement('dialog');
    dialog.className = 'chapter-download-dialog';
    dialog.setAttribute('aria-labelledby', 'chapter-download-title');
    dialog.innerHTML = '<h2 id="chapter-download-title"></h2><p role="status"></p>' +
      '<progress></progress><div class="chapter-download-actions">' +
      '<a class="btn btn-primary" download hidden>保存 ZIP</a>' +
      '<button class="btn btn-ghost" type="button">取消</button></div>';
    const heading = dialog.querySelector('h2');
    const status = dialog.querySelector('[role="status"]');
    const progress = dialog.querySelector('progress');
    const button = dialog.querySelector('button');
    const save = dialog.querySelector('a');
    const controller = new AbortController();
    heading.textContent = title;
    button.addEventListener('click', () => {
      if (button.textContent === '关闭') dialog.close();
      else {
        controller.abort();
        button.disabled = true;
        status.textContent = '正在取消…';
      }
    });
    dialog.addEventListener('cancel', event => {
      if (button.textContent !== '关闭') {
        event.preventDefault();
        button.click();
      }
    });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
    return { dialog, status, progress, button, save, controller };
  }

  async function createArchive(entries, onProgress, signal) {
    const temp = await temporaryFile();
    const stream = temp?.stream;
    const checkCancelled = () => {
      if (signal.aborted) throw new DOMException('Download cancelled', 'AbortError');
    };
    const chunks = [];
    let written = 0;
    const output = new WritableStream({
      async write(chunk) {
        checkCancelled();
        written += chunk.byteLength;
        if (stream) await stream.write(chunk);
        else {
          if (written > MEMORY_LIMIT) throw new Error('这个包对当前浏览器太大，可分节或逐讲下载。');
          chunks.push(chunk.slice());
        }
      },
      async close() { if (stream) await stream.close(); }
    });
    const zip = new window.zip.ZipWriter(output, { level: 0, useWebWorkers: false });
    const omissions = [];
    try {
      for (let index = 0; index < entries.length; index++) {
        checkCancelled();
        const entry = entries[index];
        onProgress(index, entries.length, entry.name);
        if (entry.text !== undefined) {
          await zip.add(entry.name, new window.zip.TextReader(entry.text), { signal });
          continue;
        }
        let response;
        try {
          response = await fetch(entry.url, { signal, credentials: 'omit' });
          if (response.status !== 200 || !response.body || /text\/html/i.test(response.headers.get('Content-Type') || '')) {
            await response.body?.cancel();
            throw new Error('媒体地址无法读取');
          }
        } catch (error) {
          if (signal.aborted) throw error;
          if (entry.required) throw new Error('无法读取「' + entry.name.split('/').pop() + '」。请稍后重试。');
          omissions.push(entry.name + '\n' + entry.url);
          continue;
        }
        await zip.add(entry.name, response.body, { signal });
      }
      if (omissions.length) {
        await zip.add('未能下载的配套资料.txt',
          new window.zip.TextReader(omissions.join('\n\n')), { signal });
      }
      checkCancelled();
      await zip.close();
      return {
        file: temp ? await temp.file() : new Blob(chunks, { type: ZIP_TYPE }),
        remove: temp?.remove,
        omissions: omissions.length
      };
    } catch (error) {
      if (stream) await stream.abort().catch(() => {});
      if (temp) await temp.remove();
      throw error;
    }
  }

  async function start(name, entries) {
    const ui = downloadDialog(name);
    const signal = ui.controller.signal;
    ui.status.textContent = '正在准备文件…';
    ui.progress.max = entries.length;
    ui.progress.value = 0;
    try {
      const onProgress = (index, count, filename) => {
        ui.progress.value = index;
        ui.status.textContent = (index + 1) + ' / ' + count + ' · ' + filename.split('/').pop();
      };
      const result = await createArchive(entries, onProgress, signal);
      ui.progress.value = entries.length;
      ui.status.textContent = result.omissions
        ? '已打包。部分配套资料无法读取，清单已放进 ZIP。'
        : '已打包，点击下方保存。';
      if (result.file) {
        const objectURL = URL.createObjectURL(result.file);
        let requested = false;
        const clean = () => {
          URL.revokeObjectURL(objectURL);
          result.remove?.();
        };
        ui.save.href = objectURL;
        ui.save.download = name;
        ui.save.hidden = false;
        ui.save.addEventListener('click', () => { requested = true; });
        ui.dialog.addEventListener('close', () => {
          if (requested) setTimeout(clean, 15 * 60 * 1000);
          else clean();
        }, { once: true });
        ui.save.focus();
      }
    } catch (error) {
      ui.status.textContent = signal.aborted ? '已取消下载。' :
        error.name === 'QuotaExceededError' ? '存储空间不足，可选更小一节下载。' :
        error.message || '打包失败，请稍后重试。';
    } finally {
      ui.button.textContent = '关闭';
      ui.button.disabled = false;
    }
  }

  window.JDZChapterPack = { start };
})();

