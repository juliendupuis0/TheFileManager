// Connection to the S3 storage (SeaweedFS, started with Docker Compose).
// The database only stores the information about a file (name, extension, date...);
// its content is stored here, in a "bucket", under a key equal to the file id.
// This file creates the S3 client used everywhere else, and two helpers:
//   initializeStorage  : called at startup, checks (or creates) the bucket
//   deleteStorageFiles : deletes the content of several files at once

// Load .env here too: this file is also used by the seed, without index.js
require('dotenv').config();

const {
    S3Client,
    HeadBucketCommand,
    CreateBucketCommand,
    DeleteObjectsCommand,
} = require('@aws-sdk/client-s3');

// Name of the bucket (the "folder" of the S3 storage) that holds every file
const bucket = process.env.S3_BUCKET;

// S3 client, configured with the values of .env.
// forcePathStyle: the URL is http://localhost:8333/bucket/key (needed by SeaweedFS),
// instead of http://bucket.localhost:8333/key (the default of Amazon S3)
const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION || 'eu-west-3',
    credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY,
        secretAccessKey: process.env.S3_SECRET_KEY,
    },
    forcePathStyle: true,
});

// Number of connection attempts, and the wait between two attempts
const MAX_ATTEMPTS = 30;
const RETRY_DELAY_MS = 1000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Check that the bucket exists, and create it if it does not.
// Right after "docker compose up -d", SeaweedFS needs a few seconds before it
// accepts connections: until then we wait and try again (30 seconds at most).
async function initializeStorage() {
    for (let attempt = 1; ; attempt += 1) {
        try {
            await s3.send(new HeadBucketCommand({ Bucket: bucket }));
            console.log(`Successfully connected to bucket '${bucket}'.`);
            return;
        } catch (error) {
            // The server answered "not found": it is ready, but the bucket does not exist yet
            if (
                error.$metadata?.httpStatusCode === 404 ||
                error.name === 'NotFound' ||
                error.name === 'NoSuchBucket'
            ) {
                await s3.send(new CreateBucketCommand({ Bucket: bucket }));
                console.log(`No S3 bucket found, S3 bucket '${bucket}' created.`);
                return;
            }

            // Any other error (server not started yet...): try again, or give up after the last attempt
            if (attempt >= MAX_ATTEMPTS) throw error;
            console.log(`S3 storage not ready yet (attempt ${attempt}/${MAX_ATTEMPTS}), retrying in 1 second...`);
            await wait(RETRY_DELAY_MS);
        }
    }
}

// Delete the stored content of the given files (S3 key = file id).
// S3 accepts at most 1000 keys per request, so we send them in batches.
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
