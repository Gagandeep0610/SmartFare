import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const frontendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDirectory = path.join(frontendDirectory, "assets-src");
const publicAssetsDirectory = path.join(frontendDirectory, "public", "assets");
const sourceManifestDirectory = path.join(frontendDirectory, "src", "assets");
const categories = ["airlines", "hero", "cities", "cabins", "offers"];
const allowedExtensions = new Set([".svg", ".png", ".jpg", ".jpeg", ".webp"]);
const manifest = Object.fromEntries(categories.map((category) => [category, []]));
const totals = Object.fromEntries(
  categories.map((category) => [category, { before: 0, after: 0 }]),
);
const credits = ["# Asset credits", "", "| Source file | Source | Licence |", "| --- | --- | --- |"];
const generatedFiles = [];

function slugFromFileName(fileName) {
  return path
    .parse(fileName)
    .name.normalize("NFKD")
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function formatKilobytes(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

async function getFiles(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile()).map((entry) => entry.name).sort();
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function getImageDimensions(filePath, extension) {
  const metadata = await sharp(filePath).metadata();
  if (metadata.width && metadata.height) {
    return { width: metadata.width, height: metadata.height };
  }

  if (extension === ".svg") {
    const svg = await readFile(filePath, "utf8");
    const viewBox = svg.match(/viewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)/i);
    if (viewBox) {
      return { width: Number(viewBox[1]), height: Number(viewBox[2]) };
    }
  }

  return { width: null, height: null };
}

async function outputSize(filePath) {
  const fileInfo = await stat(filePath);
  return fileInfo.size;
}

for (const category of categories) {
  const sourceCategoryDirectory = path.join(sourceDirectory, category);
  const publicCategoryDirectory = path.join(publicAssetsDirectory, category);
  await mkdir(publicCategoryDirectory, { recursive: true });

  for (const fileName of await getFiles(sourceCategoryDirectory)) {
    const extension = path.extname(fileName).toLowerCase();
    const inputPath = path.join(sourceCategoryDirectory, fileName);
    const inputInfo = await stat(inputPath);
    totals[category].before += inputInfo.size;
    credits.push(`| \`${category}/${fileName}\` |  |  |`);

    if (!allowedExtensions.has(extension)) {
      console.warn(`[assets] Skipping unsupported file: ${category}/${fileName}`);
      continue;
    }
    if (inputInfo.size === 0) {
      console.warn(`[assets] Skipping empty file: ${category}/${fileName}`);
      continue;
    }

    const slug = slugFromFileName(fileName);
    if (!slug) {
      console.warn(`[assets] Skipping file with an empty slug: ${category}/${fileName}`);
      continue;
    }

    const entry = { slug };
    try {
      const dimensions = await getImageDimensions(inputPath, extension);

      if (category === "airlines" && extension === ".svg") {
        const outputName = `${slug}.svg`;
        const outputPath = path.join(publicCategoryDirectory, outputName);
        await copyFile(inputPath, outputPath);
        const outputBytes = await outputSize(outputPath);
        totals[category].after += outputBytes;
        generatedFiles.push(`${category}/${outputName}`);
        Object.assign(entry, {
          src: `/assets/${category}/${outputName}`,
          w: dimensions.width,
          h: dimensions.height,
        });
      } else if (category === "hero") {
        const outputName = `${slug}.webp`;
        const output960Name = `${slug}-960.webp`;
        const outputPath = path.join(publicCategoryDirectory, outputName);
        const output960Path = path.join(publicCategoryDirectory, output960Name);
        const mainInfo = await sharp(inputPath)
          .rotate()
          .resize({ width: 1920, fit: "inside" })
          .webp({ quality: 78 })
          .toFile(outputPath);
        const smallInfo = await sharp(inputPath)
          .rotate()
          .resize({ width: 960, fit: "inside" })
          .webp({ quality: 78 })
          .toFile(output960Path);
        totals[category].after +=
          (await outputSize(outputPath)) + (await outputSize(output960Path));
        generatedFiles.push(`${category}/${outputName}`, `${category}/${output960Name}`);
        Object.assign(entry, {
          src: `/assets/${category}/${outputName}`,
          src960: `/assets/${category}/${output960Name}`,
          w: mainInfo.width,
          h: mainInfo.height,
          w960: smallInfo.width,
          h960: smallInfo.height,
        });
      } else if (category === "cities") {
        const outputName = `${slug}.webp`;
        const outputPath = path.join(publicCategoryDirectory, outputName);
        const outputInfo = await sharp(inputPath)
          .rotate()
          .resize(320, 320, { fit: "cover" })
          .webp({ quality: 82 })
          .toFile(outputPath);
        totals[category].after += await outputSize(outputPath);
        generatedFiles.push(`${category}/${outputName}`);
        Object.assign(entry, {
          src: `/assets/${category}/${outputName}`,
          w: outputInfo.width,
          h: outputInfo.height,
        });
      } else if (category === "cabins") {
        const outputName = `${slug}.webp`;
        const outputPath = path.join(publicCategoryDirectory, outputName);
        const outputInfo = await sharp(inputPath)
          .rotate()
          .resize(1200, 600, { fit: "cover" })
          .webp({ quality: 82 })
          .toFile(outputPath);
        totals[category].after += await outputSize(outputPath);
        generatedFiles.push(`${category}/${outputName}`);
        Object.assign(entry, {
          src: `/assets/${category}/${outputName}`,
          w: outputInfo.width,
          h: outputInfo.height,
        });
      } else if (category === "offers") {
        const outputName = `${slug}.webp`;
        const outputPath = path.join(publicCategoryDirectory, outputName);
        const outputInfo = await sharp(inputPath)
          .rotate()
          .resize(600, 400, { fit: "cover" })
          .webp({ quality: 82 })
          .toFile(outputPath);
        totals[category].after += await outputSize(outputPath);
        generatedFiles.push(`${category}/${outputName}`);
        Object.assign(entry, {
          src: `/assets/${category}/${outputName}`,
          w: outputInfo.width,
          h: outputInfo.height,
        });
      } else if (category === "airlines") {
        const outputName = `${slug}.webp`;
        const outputPath = path.join(publicCategoryDirectory, outputName);
        const outputInfo = await sharp(inputPath)
          .rotate()
          .resize({ width: 256, height: 256, fit: "inside" })
          .webp({ quality: 82, alphaQuality: 100 })
          .toFile(outputPath);
        totals[category].after += await outputSize(outputPath);
        generatedFiles.push(`${category}/${outputName}`);
        Object.assign(entry, {
          src: `/assets/${category}/${outputName}`,
          w: outputInfo.width,
          h: outputInfo.height,
        });
      } else {
        continue;
      }

      manifest[category].push(entry);
    } catch (error) {
      console.warn(
        `[assets] Skipping unreadable file: ${category}/${fileName} (${error.message})`,
      );
    }
  }
}

const serializedManifest = `${JSON.stringify(manifest, null, 2)}\n`;
await mkdir(sourceManifestDirectory, { recursive: true });
await writeFile(path.join(publicAssetsDirectory, "manifest.json"), serializedManifest);
await writeFile(path.join(sourceManifestDirectory, "manifest.json"), serializedManifest);
await writeFile(
  path.join(publicAssetsDirectory, "CREDITS.md"),
  `${credits.join("\n")}\n`,
);

console.log("\nAsset sizes by folder:");
for (const category of categories) {
  console.log(
    `  ${category}: ${formatKilobytes(totals[category].before)} source -> ${formatKilobytes(totals[category].after)} optimized`,
  );
}
console.log("\nManifest entries:");
for (const category of categories) {
  console.log(`  ${category}: ${manifest[category].length}`);
}
console.log(`Generated ${generatedFiles.length} optimized asset file(s).`);
