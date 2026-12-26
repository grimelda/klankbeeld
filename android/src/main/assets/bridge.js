/*
 * What a browser does for the page and Android's web view does not: saving files, and
 * keeping the screen on. The page asks for both as it would in any browser.
 */
(function () {
  // navigator.wakeLock, as in a browser.
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    const lock = new EventTarget();
    lock.release = async () => { AndroidScreen.stayOn(false); lock.dispatchEvent(new Event('release')); };
    AndroidScreen.stayOn(true);
    return lock;
  } } });

  // Files that the page offers as a download go to Android, a megabyte at a time.
  const click = HTMLElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download || !this.href.startsWith('blob:')) { click.call(this); return; }
    save(this.href, this.download);
  };
  const base64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  async function save(url, name) {
    let id = 0;
    try {
      const blob = await (await fetch(url)).blob(), step = 1 << 20;
      id = AndroidFiles.open(name, blob.type);
      if (!id) throw new Error('no file');
      for (let i = 0; i < blob.size; i += step) {
        if (!AndroidFiles.write(id, await base64(blob.slice(i, i + step)))) throw new Error('not written');
      }
      AndroidFiles.close(id, true);
    } catch (e) {
      AndroidFiles.close(id, false);
    }
  }
})();
