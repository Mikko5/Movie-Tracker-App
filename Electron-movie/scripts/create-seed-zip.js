/**
 * Generates the sample Letterboxd export ZIP (seed-letterboxd-export.zip)
 * used for testing Bulk ZIP Import, review merging, and duplicate detection.
 */

const path = require('path');
const AdmZip = require('adm-zip');

const DIARY_CSV = [
    'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date',
    '2024-01-02,The Prestige,2006,https://boxd.it/5sRy03,4.5,No,cinema,2024-01-01',
    '2020-12-14,Interstellar,2014,https://boxd.it/5c0mKD,4.5,No,blu-ray,2020-12-14',
    '2024-01-17,Society of the Snow,2023,https://boxd.it/5C0BET,5,No,netflix,2024-01-16',
    '2025-01-20,Rush,2013,https://boxd.it/8yvoF5,4,No,hbo,2025-01-20',
    '2024-03-05,Dune: Part Two,2024,https://boxd.it/8qfA3P,4.5,No,cinema,2024-03-04'
].join('\n');

const REVIEWS_CSV = [
    'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date',
    '2024-01-02,The Prestige,2006,https://boxd.it/5sRy03,4.5,,Hans Klok is er niks bij - meesterwerk van Nolan.,cinema,2024-01-01',
    '2020-12-14,Interstellar,2014,https://boxd.it/5c0mKD,4.5,,Mankind was born on Earth. It was never meant to die here. Exceptional score by Hans Zimmer.,blu-ray,2020-12-14',
    '2024-01-17,Society of the Snow,2023,https://boxd.it/5C0BET,5,,Incredibly visceral and emotional survival masterpiece.,netflix,2024-01-16'
].join('\n');

function createSeedZip() {
    const projectRoot = path.resolve(__dirname, '..');
    const outputPath = path.join(projectRoot, 'seed-letterboxd-export.zip');

    const zip = new AdmZip();
    zip.addFile('diary.csv', Buffer.from(DIARY_CSV, 'utf8'));
    zip.addFile('reviews.csv', Buffer.from(REVIEWS_CSV, 'utf8'));
    zip.writeZip(outputPath);

    console.log(`📦 Generated seed Letterboxd ZIP: ${outputPath}`);
    return outputPath;
}

if (require.main === module) {
    createSeedZip();
}

module.exports = { createSeedZip };
