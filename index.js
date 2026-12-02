import { logbook } from "@fangorn-network/logbook";
import { poll } from "@fangorn-network/logbook/sources";

if (!process.env.APP_URL || !process.env.FANGORN_TOKEN || !process.env.REPO_NAME)
    throw new Error("One or more env vars are not set.")

const lb = logbook({
    app: process.env.APP_URL,
    token: process.env.FANGORN_TOKEN,
    // publish batch every 2 hrs = 60 secs * 120
    every: 60_000 * 120
});


// the bluesky handles we will poll
const HANDLES = [
    "apnews.com",
    "npr.org",
    "nytimes.com",
    "theguardian.com",
    "propublica.org",
    "techcrunch.com",
    "politico.com",
    "joshgerstein.bsky.social",
    "josephcox.bsky.social",
];

// start one poller per handle, each writing into the same repo
const stops = HANDLES.map((handle) =>
    poll(lb, {
        url: `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(handle)}&filter=posts_no_replies&limit=30`,
        repo: process.env.REPO_NAME,
        every: 60_000,
        items: "feed",
        // Extract the unique record key from the AT URI (at://did:plc:.../app.bsky.feed.post/<rkey>)
        id: (item) => `${item.post.author.handle}-${item.post.uri.split("/").pop()}`,
        type: "post",
        map: (item) => ({
            uri: item.post.uri,
            cid: item.post.cid,
            author: item.post.author.handle,
            displayName: item.post.author.displayName ?? item.post.author.handle,
            text: item.post.record.text,
            createdAt: item.post.record.createdAt,
            // Include alt text or quoted post text if present so semantic search indexes it too
            embedText: item.post.embed?.images?.map((img) => img.alt).filter(Boolean).join(" ")
                || item.post.embed?.record?.value?.text
                || null,
            isRepost: Boolean(item.reason),
        }),
    })
);

const flushed = setInterval(() => console.log(`${new Date().toISOString()} pending ${lb.pending}`), 60_000);

process.on("SIGINT", async () => {
    stops.forEach((stop) => stop());
    clearInterval(flushed);
    console.log(await lb.close());
    process.exit(0);
});