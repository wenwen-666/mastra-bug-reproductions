import assert from 'node:assert/strict';
import { MastraBrowser, ThreadManager } from '@mastra/core/browser';

const state = { tabs: [{ url: 'https://thread-a.example/' }], activeTabIndex: 0 };

class LocalThreads extends ThreadManager {
  async createSession(threadId) { return { threadId, createdAt: 0 }; }
  getManagerForSession() { return {}; }
  async doDestroySession() {}
}

class LocalBrowser extends MastraBrowser {
  id = 'local';
  name = 'Local';
  provider = 'local';
  threadManager = new LocalThreads({ scope: 'thread' });

  async doLaunch() {}
  async doClose() {}
  async getActivePage() { return null; }
  getTools() { return {}; }

  getBrowserStateForThread(id) {
    return id === 'thread-a' ? state : null;
  }

  async getBrowserState(id = this.getCurrentThread()) {
    const snapshot = this.getBrowserStateForThread(id);
    if (snapshot) this.threadManager.updateBrowserState(id, snapshot);
    return snapshot;
  }
}

class FixedBrowser extends LocalBrowser {
  getLastBrowserState(id) {
    if (this.getScope() === 'thread' && id !== undefined) {
      return this.threadManager.getSavedBrowserState(id);
    }
    return super.getLastBrowserState(id);
  }
}

const Browser = process.argv.includes('--fixed') ? FixedBrowser : LocalBrowser;
const browser = new Browser({ scope: 'thread', headless: true });
await browser.launch('thread-a');
assert.equal(browser.getLastBrowserState('thread-b'), undefined);
await browser.close();

assert.deepEqual(browser.getLastBrowserState('thread-a'), state);
assert.equal(browser.threadManager.getSavedBrowserState('thread-b'), undefined);
const actual = browser.getLastBrowserState('thread-b');
console.log('thread-b after close:', actual);
assert.equal(actual, undefined);
