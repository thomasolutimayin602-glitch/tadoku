const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const ASSET_DIR = path.join(ROOT, "assets", "comics");
const API_KEY = process.env.AGNES_API_KEY || "sk-timdh9ZI3tGGbijV9xfJNxvVfEg0ld73ecRoKTJcXBLm2wlN";
const BASE_URL = "https://apihub.agnes-ai.com/v1";

const COVERS = [
  {
    slug: "blue_ticket",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A quiet small town train station with a retro blue train stopped on a rainy afternoon. Two cute children, Aoi (a young girl) and Ren (a young boy), stand on the platform. Bright, warm, nostalgic, aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "lost_lunchbox",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A cozy Japanese home kitchen and garden in the bright morning sun. A young boy named Yu is looking at his cute lunchbox wrap. Bright, warm, cheerful, aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "first_errand",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A charming local Japanese shopping street with small stores under a bright blue sky. A young girl named Mai is holding a small shopping bag with a big smile. Bright, warm, nostalgic, aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "clinic_day",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A cozy, warm medical clinic reception lobby. A young boy named Yuto with a mask is sitting next to his caring mother. Gentle, comforting, warm, soft aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "library_key",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A quiet, cozy school library filled with books, sunbeams streaming through high windows. A young girl named Rina is holding a small golden key, looking curious. Peaceful, magical, warm, aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "weather_trip",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A scenic mountain trail in lush green mountains with light mist and rain. A family wearing raincoats looking at a mountain view with umbrellas. Fresh, misty, natural, warm aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "town_map_cat",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A quiet local town street with retro buildings. A young child holding a paper map, next to a cute white stray cat sitting on a brick wall. Warm, cozy, adventurous, aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "new_friend_class",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A bright school classroom with desks. Two school children, a transfer student and a classmate, smiling and talking to each other near the window. Bright, friendly, youthful, warm aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  },
  {
    slug: "sunday_cleaning",
    prompt: "Create a beautiful watercolor anime-style book cover illustration for a Japanese learning manga. Setting: A cozy Japanese living room during a bright Sunday morning. A family cleaning up together, holding duster and cloth, smiling and finding an old treasure box. Cheerful, warm, happy family, aesthetic lighting. Clean layout, no text, no captions, no watermarks, single panel."
  }
];

async function generateCover(cover) {
  const outputPath = path.join(ASSET_DIR, cover.slug, "cover.png");
  if (fs.existsSync(outputPath)) {
    console.log(`Cover already exists for: ${cover.slug}`);
    return;
  }

  console.log(`Generating cover for: ${cover.slug}...`);
  const url = `${BASE_URL}/images/generations`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "agnes-image-2.1-flash",
      prompt: cover.prompt,
      size: "768x1152"
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`HTTP error ${response.status}: ${text}`);
  }

  const json = await response.json();
  const item = Array.isArray(json.data) ? json.data[0] : json;
  const imageUrl = item?.url || item?.image_url;
  
  if (!imageUrl) {
    throw new Error(`No image URL returned: ${JSON.stringify(json)}`);
  }

  // Download image
  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) {
    throw new Error(`Failed to download image from ${imageUrl}`);
  }

  const buffer = Buffer.from(await imgRes.arrayBuffer());
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, buffer);
  console.log(`Saved cover: ${outputPath}`);
}

async function main() {
  if (!API_KEY) {
    console.error("Error: AGNES_API_KEY environment variable is not defined.");
    process.exit(1);
  }

  for (const cover of COVERS) {
    try {
      await generateCover(cover);
      // Optional small delay between calls
      await new Promise(resolve => setTimeout(resolve, 3000));
    } catch (e) {
      console.error(`Failed to generate cover for ${cover.slug}:`, e.message);
    }
  }
  console.log("Cover generation processing completed.");
}

main();
