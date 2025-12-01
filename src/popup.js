'use strict';

import './popup.css';

const ALL_VARIABLES = [
  'state',
  'pattern',
  'mode',
  's3Mode',
  'filename',
  'filetype',
  'requestType',
  'project',
  'adhocProject',
  'regularProject',
];
const renderProjectField = (type) => {
  console.log('Rendering project input as: ', type);
  const projectWrapper = document.getElementById('project-wrapper');

  if (type === 'adhoc') {
    projectWrapper.innerHTML = `
      <input type="text" id="adhocProject" class="dropdown" placeholder="Enter project name" />
    `;

    // Attach event listener after element is in DOM
    setTimeout(() => {
      const input = document.getElementById('adhocProject');
      if (input) {
        chrome.storage.sync.get(['adhocProject'], (data) => {
          input.value = data.adhocProject || '';
          print('adhoc project ', input.value);
          chrome.storage.sync.set({
            project: input.value,
          });
        });

        input.addEventListener('input', (e) => {
          updateStorageAndUI('adhocProject', e.target.value);
          updateStorageAndUI('project', e.target.value);
        });
      }
    }, 0);
  } else {
    chrome.storage.sync.get(['regularProject', 'downloadTypes'], (data) => {
      const downloadTypes = data.downloadTypes;

      let html = '<select id="regularProject" class="dropdown">\n';
      Object.entries(downloadTypes).forEach(([key, value]) => {
        html += `  <option value="${key}">${value}</option>\n`;
      });
      html += '</select>';

      projectWrapper.innerHTML = html;

      setTimeout(() => {
        const select = document.getElementById('regularProject');
        if (select) {
          chrome.storage.sync.get(['regularProject'], (data) => {
            select.value = data.regularProject || '';
            print('regular project ', select.value);
            chrome.storage.sync.set({
              project: select.value,
            });
          });
          select.addEventListener('input', (e) => {
            updateStorageAndUI('regularProject', e.target.value);
            updateStorageAndUI('project', e.target.value);
          });
        }
      }, 0);
    });
  }
};

// Helper to send a message with the current state to the content script
const sendMessageToBackgroundScript = () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs.length) return;

    const currentTab = tabs[0];
    chrome.storage.sync.set({
      tab: currentTab, // we are accessing variables in the debugger  with chrome storage so we have to set the tab for the debugger to know which tab to monitor
    });

    chrome.storage.sync.get(ALL_VARIABLES, (data) => {
      const message = {
        type: 'toggleRequestInterception',
        state: data.state,
        tab: currentTab,
      };
      console.log('Sending message to Background script: ', message);
      chrome.runtime.sendMessage(message, (response) => {
        console.log('Response from Background script:', response);
      });
    });
  });
};

// Helper to update Chrome storage and UI
const updateStorageAndUI = (key, value, elementId, updateUI = true) => {
  console.log(`Updating Storage and UI for ${key} to ${value}`);
  chrome.storage.sync.set({ [key]: value }, () => {
    if (updateUI && elementId) {
      const element = document.getElementById(elementId);
      if (element.type === 'checkbox') {
        element.checked = value;
      } else {
        element.value = value;
      }
    }
    // Ensure content script is aware of the  state whenever it is updated
    sendMessageToBackgroundScript();
  });
};

// Update function for handling the tab changes
const handleTabChange = (btn) => {
  const tabType = btn.dataset.tab;
  btn.classList.add('active');
  renderProjectField(tabType);

  // Update the requestType in storage
  updateStorageAndUI('requestType', tabType);

  // Switch off request interception when changing the tab
  updateStorageAndUI('state', 'OFF');
  document.getElementById('stateBtn').textContent = 'OFF';
};

// Initialize the popup with values from Chrome storage
const setupStorage = (defaults) => {
  chrome.storage.sync.get(ALL_VARIABLES, (data) => {
    const state = data.state || defaults.state;
    const pattern = data.pattern || defaults.pattern;
    const filename = data.filename || pattern;
    const filetype = data.filetype || defaults.filetype;
    const project = data.project || defaults.project;
    const mode = data.mode != undefined ? data.mode : defaults.mode;
    const s3Mode = data.s3Mode != undefined ? data.s3Mode : defaults.s3Mode;
    const requestType = data.requestType || defaults.requestType;

    // Sync defaults to Chrome storage if not present
    chrome.storage.sync.set({
      state,
      pattern,
      mode,
      filename,
      filetype,
      project,
      s3Mode,
      requestType,
    });

    // Update UI with the initial values
    document.getElementById('stateBtn').textContent = state;
    document.getElementById('project').value = project;
    document.getElementById('requestPattern').value = pattern;
    document.getElementById('filename').value = filename;
    document.getElementById('filetype').value = filetype;
    document.getElementById('modeSwitch').checked = mode;
    document.getElementById('s3ModeSwitch').checked = s3Mode;

    // Update active tab based on requestType from storage
    const tabButtons = document.querySelectorAll('.tab-btn');
    tabButtons.forEach((btn) => {
      if (btn.dataset.tab === requestType) {
        btn.classList.add('active');
        renderProjectField(requestType);
      } else {
        btn.classList.remove('active');
      }
      btn.addEventListener('click', () => {
        tabButtons.forEach((b) => b.classList.remove('active'));
        handleTabChange(btn);
      });
    });

    // Add event listeners for other inputs
    document
      .getElementById('requestPattern')
      .addEventListener('input', (e) =>
        updateStorageAndUI('pattern', e.target.value)
      );
    document
      .getElementById('filename')
      .addEventListener('input', (e) =>
        updateStorageAndUI('filename', e.target.value)
      );
    document
      .getElementById('filetype')
      .addEventListener('change', (e) =>
        updateStorageAndUI('filetype', e.target.value)
      );
    document
      .getElementById('modeSwitch')
      .addEventListener('change', (e) =>
        updateStorageAndUI('mode', e.target.checked)
      );
    document
      .getElementById('s3ModeSwitch')
      .addEventListener('change', (e) =>
        updateStorageAndUI('s3Mode', e.target.checked)
      );
    document.getElementById('stateBtn').addEventListener('click', () => {
      chrome.storage.sync.get(['state'], (data) => {
        var state = data.state;
        var newState = state === 'ON' ? 'OFF' : 'ON';
        updateStorageAndUI('state', newState);
        document.getElementById('stateBtn').textContent = newState;
      });
    });
  });
};

document.addEventListener('DOMContentLoaded', () => {
  setupStorage({
    state: 'OFF',
    pattern: 'rcmd_items',
    filetype: 'json',
    project: 'Daily Collection',
    s3Mode: true,
    mode: false,
    requestType: 'adhoc',
  });
});
