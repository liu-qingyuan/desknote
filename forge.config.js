const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');

module.exports = {
    packagerConfig: {
        asar: true,
        ...(process.env.ELECTRON_ZIP_DIR ? { electronZipDir: process.env.ELECTRON_ZIP_DIR } : {}),
        appBundleId: 'com.desknote.local-assistant',
        extendInfo: {
            LSUIElement: true,
            NSMicrophoneUsageDescription: 'Use local Qwen ASR to transcribe Chinese and English audio.',
            NSAudioCaptureUsageDescription: 'Transcribe selected system audio locally.',
        },
        ignore: [/^\/work($|\/)/, /^\/tests($|\/)/, /^\/docs($|\/)/, /^\/src\/offer($|\/)/],
        extraResource: ['./src/assets/SystemAudioDump', './src/assets/desknote-ocr'],
        name: 'Desknote',
        icon: 'src/assets/desk-note',
        // use `security find-identity -v -p codesigning` to find your identity
        // for macos signing
        // also fuck apple
        // osxSign: {
        //    identity: '<paste your identity here>',
        //   optionsForFile: (filePath) => {
        //       return {
        //           entitlements: 'entitlements.plist',
        //       };
        //   },
        // },
        // notarize if off cuz i ran this for 6 hours and it still didnt finish
        // osxNotarize: {
        //    appleId: 'your apple id',
        //    appleIdPassword: 'app specific password',
        //    teamId: 'your team id',
        // },
    },
    hooks: {
        postPackage: async (config, { platform, outputPaths }) => {
            if (platform !== 'darwin' || process.platform !== 'darwin') return;
            // Choose a locally installed signing certificate explicitly via CSC_NAME.
            // A real certificate keeps the designated requirement stable across rebuilds; '-' does not.
            const identity = (process.env.CSC_NAME || '').trim();
            if (!identity || identity === '-' || /^ad[ -]?hoc$/i.test(identity)) {
                throw new Error('需要有效证书，不能退回临时签名（ad-hoc）。请设置 CSC_NAME。');
            }
            const execFile = require('node:util').promisify(require('node:child_process').execFile);
            for (const output of outputPaths) {
                const app = require('node:path').join(output, config.packagerConfig.name + '.app');
                await execFile('/usr/bin/codesign', [
                    '--force',
                    '--deep',
                    '--sign',
                    identity,
                    '--timestamp',
                    '--preserve-metadata=entitlements',
                    app,
                ]);
                await execFile('/usr/bin/codesign', [
                    '--force',
                    '--sign',
                    identity,
                    '--timestamp',
                    '--identifier',
                    config.packagerConfig.appBundleId,
                    '--preserve-metadata=entitlements',
                    app,
                ]);
                await execFile('/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', app]);
            }
        },
    },
    rebuildConfig: {},
    makers: [
        {
            name: '@electron-forge/maker-squirrel',
            config: {
                name: 'desknote',
                productName: 'Desknote',
                shortcutName: 'Desknote',
                createDesktopShortcut: true,
                createStartMenuShortcut: true,
            },
        },
        {
            name: '@electron-forge/maker-dmg',
            platforms: ['darwin'],
        },
        {
            name: '@reforged/maker-appimage',
            platforms: ['linux'],
            config: {
                options: {
                    name: 'Desknote',
                    productName: 'Desknote',
                    genericName: 'AI Assistant',
                    description: 'AI assistant for interviews and learning',
                    categories: ['Development', 'Education'],
                    icon: 'src/assets/desk-note.png',
                },
            },
        },
    ],
    plugins: [
        {
            name: '@electron-forge/plugin-auto-unpack-natives',
            config: {},
        },
        // Fuses are used to enable/disable various Electron functionality
        // at package time, before code signing the application
        new FusesPlugin({
            version: FuseVersion.V1,
            [FuseV1Options.RunAsNode]: false,
            [FuseV1Options.EnableCookieEncryption]: true,
            [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
            [FuseV1Options.EnableNodeCliInspectArguments]: false,
            [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
            [FuseV1Options.OnlyLoadAppFromAsar]: true,
        }),
    ],
};
