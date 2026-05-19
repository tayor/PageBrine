import type { ArchiveIndex, SearchDocument } from "./types";

const now = "2026-05-15T02:42:00.000Z";

export const sampleDocuments: SearchDocument[] = [
  {
    captureId: "2026-05-13T10-42-00Z_openai",
    capturedAt: "2026-05-13T10:42:00.000Z",
    url: "https://openai.com/index/gpt-4o/",
    normalizedUrl: "https://openai.com/index/gpt-4o",
    canonicalUrl: "https://openai.com/index/gpt-4o/",
    domain: "openai.com",
    title: "Introducing GPT-4o | OpenAI",
    text: "We are announcing GPT-4o, our new flagship model that can reason across audio, vision, and text in real time.",
    snippet: "We are announcing GPT-4o, our new flagship model that can reason across audio, vision, and text in real time.",
    tags: ["ai", "research"],
    notes: "Model launch reference.",
    collectionIds: ["ml-resources"],
    favorite: false,
    status: "complete",
    screenshotPath: "captures/openai.com/2026/05/2026-05-13T10-42-00Z_openai/screenshot.png",
    folderPath: "captures/openai.com/2026/05/2026-05-13T10-42-00Z_openai",
    warnings: []
  },
  {
    captureId: "2026-05-12T10-42-00Z_openai",
    capturedAt: "2026-05-12T10:42:00.000Z",
    url: "https://openai.com/index/gpt-4o/",
    normalizedUrl: "https://openai.com/index/gpt-4o",
    canonicalUrl: "https://openai.com/index/gpt-4o/",
    domain: "openai.com",
    title: "Introducing GPT-4o | OpenAI",
    text: "We are announcing GPT-4o, our new flagship model that can reason across audio, vision, and text in real time. It is designed to be faster and more useful across a wider range of tasks.",
    snippet: "We are announcing GPT-4o, our new flagship model that can reason across audio, vision, and text in real time.",
    tags: ["ai", "research"],
    notes: "Previous wording for launch reference.",
    collectionIds: ["ml-resources"],
    favorite: false,
    status: "complete",
    screenshotPath: "captures/openai.com/2026/05/2026-05-12T10-42-00Z_openai/screenshot.png",
    folderPath: "captures/openai.com/2026/05/2026-05-12T10-42-00Z_openai",
    warnings: []
  },
  {
    captureId: "2026-05-12T16-18-00Z_mozilla",
    capturedAt: "2026-05-12T16:18:00.000Z",
    url: "https://www.mozilla.org/en-US/privacy/not-included/",
    normalizedUrl: "https://www.mozilla.org/en-US/privacy/not-included",
    canonicalUrl: "https://www.mozilla.org/en-US/privacy/not-included/",
    domain: "mozilla.org",
    title: "Privacy Not Included - Mozilla",
    text: "Big tech collects your data. We think that is wrong. Privacy is fundamental.",
    snippet: "Big tech collects your data. We think that is wrong. Privacy is fundamental.",
    tags: ["policy"],
    notes: "Privacy positioning.",
    collectionIds: ["q2-reading"],
    favorite: true,
    status: "complete",
    screenshotPath: "captures/mozilla.org/2026/05/2026-05-12T16-18-00Z_mozilla/screenshot.png",
    folderPath: "captures/mozilla.org/2026/05/2026-05-12T16-18-00Z_mozilla",
    warnings: []
  },
  {
    captureId: "2026-05-08T09-32-00Z_mozilla",
    capturedAt: "2026-05-08T09:32:00.000Z",
    url: "https://www.mozilla.org/en-US/privacy/not-included/",
    normalizedUrl: "https://www.mozilla.org/en-US/privacy/not-included",
    canonicalUrl: "https://www.mozilla.org/en-US/privacy/not-included/",
    domain: "mozilla.org",
    title: "Privacy Not Included - Mozilla",
    text: "Privacy is fundamental. Mozilla builds products that put people over profit and protect your privacy every step of the way.",
    snippet: "Privacy is fundamental. Mozilla builds products that put people over profit.",
    tags: ["policy"],
    notes: "Older privacy copy.",
    collectionIds: ["q2-reading"],
    favorite: false,
    status: "complete",
    screenshotPath: "captures/mozilla.org/2026/05/2026-05-08T09-32-00Z_mozilla/screenshot.png",
    folderPath: "captures/mozilla.org/2026/05/2026-05-08T09-32-00Z_mozilla",
    warnings: []
  },
  {
    captureId: "2026-05-12T11-03-00Z_github",
    capturedAt: "2026-05-12T11:03:00.000Z",
    url: "https://github.com/pricing",
    normalizedUrl: "https://github.com/pricing",
    canonicalUrl: "https://github.com/pricing",
    domain: "github.com",
    title: "Pricing - GitHub",
    text: "Compare plans and find the right tools for you and your team.",
    snippet: "Compare plans and find the right tools for you and your team.",
    tags: ["pricing"],
    notes: "Track pricing changes.",
    collectionIds: ["product-research"],
    favorite: false,
    status: "complete",
    screenshotPath: "captures/github.com/2026/05/2026-05-12T11-03-00Z_github/screenshot.png",
    folderPath: "captures/github.com/2026/05/2026-05-12T11-03-00Z_github",
    warnings: []
  },
  {
    captureId: "2026-05-11T21-27-00Z_w3c",
    capturedAt: "2026-05-11T21:27:00.000Z",
    url: "https://html.spec.whatwg.org/multipage/",
    normalizedUrl: "https://html.spec.whatwg.org/multipage",
    canonicalUrl: "https://html.spec.whatwg.org/multipage/",
    domain: "html.spec.whatwg.org",
    title: "HTML Living Standard - WHATWG",
    text: "The HTML Living Standard is a continuously updated specification maintained by the WHATWG community.",
    snippet: "The HTML Living Standard is a continuously updated specification maintained by the WHATWG community.",
    tags: ["docs"],
    notes: "Reference baseline.",
    collectionIds: ["product-research"],
    favorite: false,
    status: "complete",
    screenshotPath: "captures/html.spec.whatwg.org/2026/05/2026-05-11T21-27-00Z_w3c/screenshot.png",
    folderPath: "captures/html.spec.whatwg.org/2026/05/2026-05-11T21-27-00Z_w3c",
    warnings: []
  }
];

export function sampleIndex(): ArchiveIndex {
  return {
    documents: sampleDocuments,
    collections: [
      { id: "q2-reading", name: "Q2 Reading", createdAt: now },
      { id: "ml-resources", name: "ML Resources", createdAt: now },
      { id: "product-research", name: "Product Research", createdAt: now }
    ],
    savedSearches: [],
    updatedAt: now
  };
}
