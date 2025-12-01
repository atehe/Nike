'use strict';

// Content script file will run in the context of web page.
// With content script you can manipulate the web pages using
// Document Object Model (DOM).
// You can also pass information to the parent extension.

// We execute this script by making an entry in manifest.json file
// under `content_scripts` property

// For more information on Content Scripts,
// See https://developer.chrome.com/extensions/content_scripts

if (!window.hasContentScriptListener) {
  window.hasContentScriptListener = true;

  console.log('Content script loaded!');

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('Received message in content script:', message);

    if (message.type === 'ping') {
      sendResponse({ status: 'alive' }); // Respond to the "ping" check
      return;
    }

    if (message.type === 'triggerAlertSending') {
      alert(message.alertMessage);
      sendResponse({ status: 'Alert triggered successfully' });
    }
    if (message.type === 'getRegionFromDOM') {
      const xpath = "//div[contains(@class, 'RegionSwitch')]//text()";
      const result = document
        .evaluate(xpath, document, null, XPathResult.STRING_TYPE, null)
        .stringValue.trim();

      sendResponse({ region: result });
    }

    return true; // Keep the message channel open
  });
}
