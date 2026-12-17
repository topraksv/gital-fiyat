import { admitted, type Message } from '../services/messages.ts';
import { backgroundSearch, parseProduct } from '../services/search.ts';

// The service worker has no DOM: store pages of tracked items are parsed here, and the 6-hourly full
// search of a tracked item runs here too (without opening tabs).

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (!admitted(message?.type, sender.url, chrome.runtime.getURL(''))) return false;
  switch (message.type) {
    case 'parse-product':
      sendResponse(parseProduct(message.html, message.url));
      return false;
    case 'full-search':
      void backgroundSearch(message).then(sendResponse);
      return true;
    default:
      return false;
  }
});
