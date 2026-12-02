// S3 storage (SeaweedFS in Docker): holds the content of the files, key = file id.

// Also used by the seed, which does not go through index.js
require('dotenv').config();

const {
    S3Client,
    HeadBucketCommand,
    CreateBucketCommand,
    DeleteObjectsCommand,
} = require('@aws-sdk/client-s3');

const bucket = process.env.S3_BUCKET;

// forcePathStyle: URLs like localhost:8333/bucket/key, needed by SeaweedFS
const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION || 'eu-west-3',
    credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY,
        secretAccessKey: process.env.S3_SECRET_KEY,
    },
    forcePathStyle: true,
});

const MAX_ATTEMPTS = 30;
const RETRY_DELAY_MS = 1000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Check the bucket, or create it. Retries for 30 s while SeaweedFS is starting.
async function initializeStorage() {
    for (let attempt = 1; ; attempt += 1) {
        try {
            await s3.send(new HeadBucketCommand({ Bucket: bucket }));
            console.log(`Successfully connected to bucket '${bucket}'.`);
            return;
        } catch (error) {
            // Server ready, but no bucket yet
            if (
                error.$metadata?.httpStatusCode === 404 ||
                error.name === 'NotFound' ||
                error.name === 'NoSuchBucket'
            ) {
                await s3.send(new CreateBucketCommand({ Bucket: bucket }));
                console.log(`No S3 bucket found, S3 bucket '${bucket}' created.`);
                return;
            }

            // Server not ready yet: try again
            if (attempt >= MAX_ATTEMPTS) throw error;
            console.log(`S3 storage not ready yet (attempt ${attempt}/${MAX_ATTEMPTS}), retrying in 1 second...`);
            await wait(RETRY_DELAY_MS);
        }
    }
}

// Delete the content of several files (S3 accepts 1000 keys per request)
async function deleteStorageFiles(fileIds) {
    for (let offset = 0; offset < fileIds.length; offset += 1000) {
        const objects = fileIds
            .slice(offset, offset + 1000)
            .map((id) => ({ Key: String(id) }));
        const result = await s3.send(new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: objects, Quiet: true },
        }));

        if (result.Errors?.length) {
            throw new Error(`Could not delete ${result.Errors.length} file(s) from the storage.`);
        }
    }
}

module.exports = {
    s3,
    initializeStorage,
    deleteStorageFiles,
};
