(() => {
    const LIMITS = Object.freeze({ maxCount: 8, maxImageBytes: 15 * 1024 * 1024, maxTotalBytes: 30 * 1024 * 1024 });

    function validateQuestionImages(images) {
        if (!Array.isArray(images) || images.length < 1 || images.length > LIMITS.maxCount) throw new Error('整题截图需要 1–8 张图片。');
        let total = 0;
        for (const image of images) {
            if (!Buffer.isBuffer(image) || image.length < 1000 || image.length > LIMITS.maxImageBytes)
                throw new Error('每张截图必须是有效图片，且不超过 15 MB。');
            const png = image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
            const jpeg = image[0] === 255 && image[1] === 216 && image[2] === 255;
            if (!png && !jpeg) throw new Error('整题截图仅支持 PNG 或 JPEG。');
            total += image.length;
        }
        if (total > LIMITS.maxTotalBytes) throw new Error('整题截图总大小不能超过 30 MB。');
        return images;
    }

    function decodeQuestionImages(images) {
        if (!Array.isArray(images) || images.length < 1 || images.length > LIMITS.maxCount) throw new Error('整题截图需要 1–8 张图片。');
        let total = 0;
        for (const image of images) {
            if (
                typeof image !== 'string' ||
                image.length > Math.ceil(LIMITS.maxImageBytes / 3) * 4 ||
                image.length % 4 ||
                !/^[A-Za-z0-9+/]+={0,2}$/.test(image)
            )
                throw new Error('截图编码无效或图片超过 15 MB。');
            total += Buffer.byteLength(image, 'base64');
        }
        if (total > LIMITS.maxTotalBytes) throw new Error('整题截图总大小不能超过 30 MB。');
        return validateQuestionImages(images.map(image => Buffer.from(image, 'base64')));
    }
    if (typeof module === 'object' && module.exports) {
        module.exports = { LIMITS, validateQuestionImages, decodeQuestionImages };
    } else {
        globalThis.questionImageLimits = LIMITS;
    }
})();
