'use strict';

import { v4 as uuidv4 } from 'uuid';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import awsBase64Config from '../aws-base64-config.json';
// const { google } = require('googleapis');
// import { gapi } from 'gapi-script';

const REGULAR_DOWNLOAD_SHEET =
  'https://docs.google.com/spreadsheets/d/1V2KJUqimm6kAlUbGwzfe0mo8ePWPK_EnQiPKyJAqyGI/gviz/tq?tqx=out:json';
const encodedAWSConfig = awsBase64Config.encoded;
const awsConfig = JSON.parse(atob(encodedAWSConfig));
const s3Bucket = 'cube-external-partners-reozvytgwashzhvr';

const isPatternInText = (text, pattern) => {
  const encodedPattern = encodeURIComponent(pattern);
  return text.includes(pattern) || text.includes(encodedPattern);
};

const fetchDatetimeParts = () => {
  const now = new Date();

  // Format the date in UTC timezone
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  // Format parts to extract individual components
  const parts = formatter.formatToParts(now);
  const day = parts.find((p) => p.type === 'day').value;
  const month = parts.find((p) => p.type === 'month').value;
  const year = parts.find((p) => p.type === 'year').value;
  const hours = parts.find((p) => p.type === 'hour').value;
  const minutes = parts.find((p) => p.type === 'minute').value;
  const seconds = parts.find((p) => p.type === 'second').value;

  return { day, month, year, hours, minutes, seconds };
};

const getShortUniqueId = () => {
  const fullUuid = uuidv4(); // Generate a full UUID
  return fullUuid.substring(0, 8); // Use the first 8 characters
};

const getCurrentTimestamp = () => {
  const { day, month, year, hours, minutes, seconds } = fetchDatetimeParts();
  const timestamp = `${day}-${month}-${year}_${hours}-${minutes}-${seconds}`;
  return timestamp;
};

const getDateFilePath = () => {
  const { day, month, year } = fetchDatetimeParts();
  return `year=${year}/month=${month}/date=${day}`;
};

const toSnakeCase = (input) => {
  return input
    .replace(/\s+/g, ' ') // Replace multiple spaces with a single space
    .trim() // Remove spaces at the start and end
    .toLowerCase() // Convert the string to lowercase
    .replace(/\s+/g, '_');
  // Replace spaces with underscores
};

const downloadFile = async (blob, fileName) => {
  console.log(`Downloading ${fileName}...`);
  const reader = new FileReader();
  reader.onload = () => {
    const buffer = reader.result;
    const blobUrl = `data:${blob.type};base64,${btoa(
      new Uint8Array(buffer).reduce(
        (data, byte) => data + String.fromCharCode(byte),
        ''
      )
    )}`;
    chrome.downloads.download({
      url: blobUrl,
      filename: fileName,
      saveAs: true,
      conflictAction: 'uniquify',
    });
    console.log(`Download of ${fileName} complete`);
  };
  reader.readAsArrayBuffer(blob);
};

const extractChannelAndRegion = async (url) => {
  const channel_list = ['shopee', 'lazada'];
  const regions = ['id', 'my', 'vn', 'th', 'ph', 'sg', 'br', 'tw'];
  const default_region = 'all';

  console.log('Extracting hostname from', url);
  const parsedUrl = new URL(url);
  const hostnameParts = parsedUrl.hostname.split('.');

  // Remove 'www' if it's the first part
  const filteredParts =
    hostnameParts[0] === 'www' ? hostnameParts.slice(1) : hostnameParts;

  // Check if 'echotik' is part of the hostname
  if (filteredParts.includes('echotik')) {
    const response = await sendContentMessage({ type: 'getRegionFromDOM' });
    console.log('\n\neXTRACTED REGION: ', response);
    const echotik_region = response.region;
    console.log('echotik_region: ', echotik_region);
    return {
      channel: 'echotik',
      region: echotik_region || default_region,
    };
  }

  // Identify the channel
  const channel =
    filteredParts.find((part) => channel_list.includes(part.toLowerCase())) ||
    filteredParts[0];

  // Get region from the hostname if it matches the list
  let channel_region = filteredParts.find((part) =>
    regions.includes(part.toLowerCase())
  );
  const index_region = filteredParts[filteredParts.length - 1];

  // If the channel is in the channel list, use channel_region or index_region, otherwise use default_region
  const region = channel_list.includes(channel)
    ? channel_region || index_region
    : default_region;

  if (!channel_list.includes(channel)) {
    await sendContentMessage({
      type: 'triggerAlertSending',
      alertMessage: `!!!! PLEASE CONFIRM EXTRACTED CHANNEL IS ${channel} !!!!`,
    });
  }

  return { channel, region };
};

const uploadToS3 = async (input) => {
  console.log('Uploading to S3: ', input);

  const client = new S3Client(awsConfig);
  const command = new PutObjectCommand(input);
  const response = await client.send(command);
  console.log('Uploaded to S3: ', response);

  if (response.$metadata.httpStatusCode == 200) {
    const alertMessage = `Data Uploaded to S3\n- Project: ${input.project}\n- Channel: ${input.channel}\n- Region: ${input.region}\n- s3Path: ${input.Key}`;
    console.log(alertMessage);
    sendContentMessage({ type: 'triggerAlertSending', alertMessage });
  } else {
    const errorMessage = `!!!! SOMETHING WENT WRONG WHILE UPLOADING DATA !!!!`;
    console.log(errorMessage);
    sendContentMessage({ type: 'triggerAlertSending', errorMessage });
  }
};

const generateS3Input = async (
  blob,
  project,
  responseURL,
  fileName,
  downloadedFile = false
) => {
  const { channel, region } = await extractChannelAndRegion(responseURL);
  const dateFilePath = getDateFilePath();

  project = toSnakeCase(project); // converting it to snake case on its own as it is a user input
  project = project.replaceAll('/', ''); // removing / incase the project variable in the gssheet contains /

  const baseS3Path = toSnakeCase(
    region != null
      ? `nike/${channel}/${project}/${dateFilePath}/${region}`
      : `nike/${channel}/${project}/${dateFilePath}`
  );

  const parsedUrl = new URL(responseURL);
  const hostname = parsedUrl.hostname;
  let pathParts = parsedUrl.pathname.split('/').filter(Boolean);

  if (hostname.includes('echotik')) {
    console.log(pathParts);
    let nonParams = 'all';

    const ignore = ['api', 'v1', 'v2', 'data'];
    pathParts = pathParts.filter((p) => !ignore.includes(p));

    const hasDigitPart = pathParts.some((p) => /^\d+$/.test(p));
    const digitParts = pathParts.filter((p) => /^\d+$/.test(p));
    if (hasDigitPart) {
      nonParams = `${pathParts[0]}=${digitParts.join('_')}`;
    }

    pathParts = pathParts.filter((p) => !/^\d+$/.test(p));
    const baseFolder = pathParts.join('_');

    // Handle query params
    const params = [];
    const arrayParams = {};
    const excludeKeys = ['page', 'per_page', 'order', 'sort', 'type', 'l'];
    for (const [key, value] of parsedUrl.searchParams.entries()) {
      if (excludeKeys.includes(key)) continue;

      const decodedKey = decodeURIComponent(key);
      const decodedValue = decodeURIComponent(value)
        .replace(/\+/g, ' ')
        .replace(/ /g, '_');

      // Skip if empty
      if (!decodedValue) continue;

      // Detect array-style params: ids[]
      if (decodedKey.endsWith('[]')) {
        const baseKey = decodedKey.slice(0, -2); // remove []
        if (!arrayParams[baseKey]) arrayParams[baseKey] = [];
        arrayParams[baseKey].push(decodedValue);
        continue; // avoid pushing into normal params
      }

      // Normal params
      params.push(`${decodedKey}=${decodedValue}`);
    }

    // Convert arrayParams back into output format
    for (const key in arrayParams) {
      // join your array however you prefer (you used `|`)
      params.push(`${key}=${arrayParams[key].join(',')}`);
    }
    var paramsPart = params.length ? params.join('|') : nonParams;
    paramsPart = paramsPart.replaceAll('/', '+');

    var s3Path = toSnakeCase(
      `${baseS3Path}/${baseFolder}/${paramsPart}/${fileName}`
    );
  } else {
    var s3Path = toSnakeCase(`${baseS3Path}/${fileName}`);
  }

  const input = {
    Bucket: s3Bucket,
    Body: blob,
    Metadata: { responseURL },
    Key: s3Path,
    channel: channel,
    project: project,
    region: region,
  };

  console.log('S3 Input: ', input);
  return input;
};

const sendContentMessage = (message) => {
  try {
    return new Promise((resolve, reject) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs.length === 0) {
          console.error('No active tab found.');
          reject('No active tab found.');
          return;
        }

        const tabId = tabs[0].id;
        const tabUrl = tabs[0].url;

        if (tabUrl.startsWith('chrome://') || tabUrl.startsWith('about:')) {
          console.error('Cannot inject scripts into system pages.');
          reject('System page detected');
          return;
        }

        chrome.tabs.sendMessage(tabId, { type: 'ping' }, (response) => {
          if (chrome.runtime.lastError || !response) {
            console.log('Injecting content script...');
            chrome.scripting.executeScript(
              {
                target: { tabId },
                files: ['contentScript.js'],
              },
              () => {
                if (chrome.runtime.lastError) {
                  console.error(
                    'Script injection error:',
                    chrome.runtime.lastError.message
                  );
                  reject(chrome.runtime.lastError.message);
                  return;
                }

                // Send the actual message after injection
                chrome.tabs.sendMessage(tabId, message, (response) => {
                  if (chrome.runtime.lastError) {
                    console.error(
                      'Message error:',
                      chrome.runtime.lastError.message
                    );
                    reject(chrome.runtime.lastError.message);
                  } else {
                    console.log('Response from content script:', response);
                    resolve(response);
                  }
                });
              }
            );
          } else {
            // Content script is already present, send the message directly
            chrome.tabs.sendMessage(tabId, message, (response) => {
              if (chrome.runtime.lastError) {
                console.error(
                  'Message error:',
                  chrome.runtime.lastError.message
                );
                reject(chrome.runtime.lastError.message);
              } else {
                console.log('Response from content script:', response);
                resolve(response);
              }
            });
          }
        });
      });
    });
  } catch (err) {
    console.error('Error in sendContentMessage:', err);
  }
};

const promisifyChromeAPI = (fn, ...args) =>
  new Promise((resolve, reject) => {
    fn(...args, (result) => {
      if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
      else resolve(result);
    });
  });

// Chrome Debugger Event Listener
const debuggerListener = (debuggeeId, message, params) => {
  (async () => {
    const { tab, pattern, mode, s3Mode, filename, filetype, project } =
      await promisifyChromeAPI(
        chrome.storage.sync.get.bind(chrome.storage.sync),
        [
          'state',
          'pattern',
          'mode',
          's3Mode',
          'filename',
          'filetype',
          'tab',
          'project',
        ]
      );

    if (tab.id === debuggeeId.tabId && message === 'Network.responseReceived') {
      setTimeout(async () => {
        try {
          const response = await promisifyChromeAPI(
            chrome.debugger.sendCommand,
            { tabId: tab.id },
            'Network.getResponseBody',
            { requestId: params.requestId }
          );

          if (!response) return;

          const { body: responseBody } = response;

          if (!isPatternInText(params.response.url, pattern)) return;

          let fileType = 'text/plain';
          let fileExt = '.txt';

          if (responseBody.startsWith('{') && responseBody.endsWith('}')) {
            fileType = 'application/json';
            fileExt = '.json';
          } else if (
            responseBody.includes('</body>') &&
            responseBody.includes('</head>')
          ) {
            fileType = 'text/html';
            fileExt = '.html';
          }

          if (!fileExt.toLowerCase().includes(filetype.toLowerCase())) return;

          const blob = new Blob([responseBody], { type: fileType });
          const uniqueId = getShortUniqueId();
          const fileName = `${filename
            .replace(/[./]/g, '_')
            .trim()}_${getCurrentTimestamp()}_${uniqueId}${fileExt}`;

          if (s3Mode) {
            console.log(`Uploading ${fileName} to AWS S3`);
            const s3_input = await generateS3Input(
              blob,
              project,
              params.response.url,
              fileName,
              false
            );

            await uploadToS3(s3_input); // <<< This needs to be inside async
          }

          if (mode) {
            console.log(`Downloading ${fileName} to Local`);
            await downloadFile(blob, fileName);
          }
        } catch (err) {
          console.error('Error in debuggerListener:', err.message || err);
        }
      }, 1500);
    }
  })(); // IIFE ends here
};

// Monitoring Functions
const startMonitoring = (tab) => {
  chrome.debugger.attach({ tabId: tab.id }, '1.2', () => {
    if (chrome.runtime.lastError) console.error(chrome.runtime.lastError);
    chrome.debugger.sendCommand({ tabId: tab.id }, 'Network.enable', {}, () => {
      chrome.debugger.onEvent.addListener(debuggerListener);
    });
  });
};

const stopMonitoring = (tab) => {
  chrome.debugger.detach({ tabId: tab.id }, () => {
    if (chrome.runtime.lastError) console.error(chrome.runtime.lastError);
  });
};

const stopMonitoringAllTabs = () => {
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach((tab) => {
      stopMonitoring(tab);
    });
  });
};
// =============================================================
// 🧩 MONITOR DOWNLOADS AND UPLOAD TO S3
// =============================================================
// Track opener relationships
const tabOpeners = {};
const downloadOrigins = {};

// Listen when new tabs are created
chrome.tabs.onCreated.addListener((tab) => {
  if (tab.openerTabId) {
    tabOpeners[tab.id] = tab.openerTabId;
    console.log(`🧭 Tab ${tab.id} was opened by ${tab.openerTabId}`);
  }
});

// Clean up when a tab closes
chrome.tabs.onRemoved.addListener((tabId) => {
  delete tabOpeners[tabId];
  delete downloadOrigins[tabId];
});

// When a download starts, record the tab URL that triggered it
chrome.downloads.onCreated.addListener(async (downloadItem) => {
  try {
    // Try to get the active tab (this could be the new short-lived one)
    const tabs = await new Promise((resolve) =>
      chrome.tabs.query({ active: true, currentWindow: true }, resolve)
    );

    let originUrl = null;

    if (tabs.length > 0) {
      const activeTab = tabs[0];

      // Check if this tab was opened by another tab
      const openerTabId = tabOpeners[activeTab.id];

      if (openerTabId) {
        try {
          const openerTab = await new Promise((resolve) =>
            chrome.tabs.get(openerTabId, resolve)
          );
          originUrl = openerTab.url;
          console.log(`🌐 Using opener tab URL: ${originUrl}`);
        } catch {
          console.log('⚠️ Opener tab no longer exists, using active tab URL');
          originUrl = activeTab.url;
        }
      } else {
        originUrl = activeTab.url;
      }
    }

    // fallback if no tab was found
    if (!originUrl) originUrl = downloadItem.url;

    // store mapping for when the download completes
    downloadOrigins[downloadItem.id] = originUrl;

    console.log(`💾 Download started: ${downloadItem.url}`);
    console.log(`📍 Originating from: ${originUrl}`);
  } catch (err) {
    console.error('Error in Download onCreated:', err);
  }
});

chrome.downloads.onChanged.addListener(async (delta) => {
  if (delta.state?.current !== 'complete') return;

  try {
    const { project, state } = await new Promise((resolve) =>
      chrome.storage.sync.get(['project', 'state'], resolve)
    );

    if (state !== 'ON') return;

    const items = await new Promise((resolve) =>
      chrome.downloads.search({ id: delta.id }, resolve)
    );
    const item = items[0];
    if (!item) return;

    const filePath = item.filename;
    const fileName = filePath.split(/[\\/]/).pop();

    const fileUrl = `file://${filePath}`;
    const response = await fetch(fileUrl);
    const blob = await response.blob();

    // ✅ Get origin URL — even if the tab closed
    const originatingPageUrl = downloadOrigins[delta.id] || item.url;

    const s3_input = await generateS3Input(
      blob,
      project,
      originatingPageUrl,
      fileName,
      true
    );

    console.log(`🚀 Uploading ${fileName} (origin: ${originatingPageUrl})`);
    await uploadToS3(s3_input);

    delete downloadOrigins[delta.id];
  } catch (err) {
    console.error('❌ Upload failed:', err);
  }
});

// Message Listener
const NetworkResponseDownloader = (message, sender, sendResponse) => {
  console.log('Received message from popup:', message);
  const { state, type, tab } = message;

  if (type === 'toggleRequestInterception') {
    if (state === 'ON') {
      startMonitoring(tab);
    } else {
      stopMonitoring(tab);
      stopMonitoringAllTabs(); // Added to ensure monitoring is disabled in all tabs
    }
  }

  sendResponse({ success: true });
  return true;
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.set({ state: 'OFF' });

  fetch(REGULAR_DOWNLOAD_SHEET)
    .then((res) => res.text())
    .then((text) => {
      const json = JSON.parse(text.substr(47).slice(0, -2)); // Strip Google’s weird prefix/suffix

      console.log('Parsed rows:', json.table.rows);
      const gsheetRows = json.table.rows;

      const downloadTypesDict = {};
      gsheetRows.slice(1).forEach((row) => {
        const key = row.c[1]?.v;
        const value = row.c[2]?.v;

        if (key && value) {
          downloadTypesDict[key] = value;
        }

        if (value && !key) {
          downloadTypesDict[value] = value;
        }

        if (key && !value) {
          downloadTypesDict[key] = 'ERROR! Please reach out to acdc team';
        }

        chrome.storage.sync.set({ downloadTypes: downloadTypesDict });
      });
      console.log(downloadTypesDict);
    });
});
chrome.runtime.onMessage.addListener(NetworkResponseDownloader);
