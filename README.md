# Nike Chrome Extension

Nike is a chrome extension that listens to requests and downloads the response based on specified pattern

## Reqiuirememts

- Node and NPM
- [Chrome Extension CLI](https://github.com/dutiyesh/chrome-extension-cli) (for development)

## Setup

- Clone the `NIKE` repo and enter into it

```
git clone https://github.com/Cube-Asia/Nike
cd Nike
```

- The extension is authorized to upload to AWS s3 using the `aws-base64-config.json` so the file should be populated with the correct credentials accordingly

- Create the extension to be installed with;

```
npm install .
npm run watch
```

This will build the extension for installation in chrome as well as watch the codebase for any changes.

### **To install the extension in your chrome**:

- Open [chrome://extensions](chrome://extensions)
- Check the **Developer mode** checkbox
- Click on the **Load unpacked extension** button
- Select the folder `Nike/build`

**To pack the extension to share:**

```
npm run pack
```

This packs the extension in the `release` folder which can be shared to the users
