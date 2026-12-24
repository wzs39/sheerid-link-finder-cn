"use strict";

const DEFAULT_TITLE = "打开或隐藏 SheerID 链接助手";
const ERROR_TITLE = "无法在此页面打开面板（浏览器受限页面）";
const BADGE_BG = "#165c54";
const BADGE_ERROR_BG = "#b33a3a";

async function setBadgeCount(tabId, count) {
  if (tabId === undefined) return;
  try {
    if (count > 0) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_BG });
      await chrome.action.setBadgeText({ tabId, text: count > 99 ? "99+" : String(count) });
      await chrome.action.setTitle({
        tabId,
        title: `发现 ${count} 条 SheerID 验证链接（点击打开/隐藏面板）`,
      });
    } else {
      await chrome.action.setBadgeText({ tabId, text: "" });
      await chrome.action.setTitle({ tabId, title: DEFAULT_TITLE });
    }
  } catch {
    // 移动端浏览器可能不支持角标或标签页已关闭
  }
}

async function setErrorBadge(tabId) {
  if (tabId === undefined) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_ERROR_BG });
    await chrome.action.setBadgeText({ tabId, text: "!" });
    await chrome.action.setTitle({ tabId, title: ERROR_TITLE });
  } catch {
    // 忽略瞬态错误
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "SHEERID_BADGE") return;
  const tabId = sender.tab ? sender.tab.id : undefined;
  const count = Number.isFinite(message.count) ? Math.max(0, Math.floor(message.count)) : 0;
  setBadgeCount(tabId, count).then(() => sendResponse({ ok: true }));
  return true;
});

chrome.action.onClicked.addListener(async (tab) => {
  const tabId = tab ? tab.id : undefined;
  if (tabId === undefined) return;

  try {
    await chrome.tabs.sendMessage(tabId, { type: "SHEERID_TOGGLE" });
    return;
  } catch {
    // 页面尚未注入脚本（如扩展刚安装或重载），继续尝试动态注入
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["core.js", "panel.js"],
    });
    await chrome.tabs.sendMessage(tabId, { type: "SHEERID_OPEN" });
  } catch (error) {
    console.debug("SheerID 链接助手无法注入当前标签页:", tabId, error.message);
    await setErrorBadge(tabId);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== "loading") return;
  setBadgeCount(tabId, 0);
});
