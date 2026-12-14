import test from 'node:test';
import assert from 'node:assert/strict';
import minecraftData from 'minecraft-data';

const supportedVersions = [
  '1.21.1',
  '1.21.3',
  '1.21.4',
  '1.21.5',
  '1.21.6',
  '1.21.8',
  '1.21.9',
  '1.21.10',
  '1.21.11',
  '26.1',
  '26.2',
  '26.3'
];

for (const version of supportedVersions) {
  test(`minecraft-data contains Java protocol data for ${version}`, () => {
    const data = minecraftData(version);
    assert.ok(data, `Missing protocol data for Minecraft ${version}`);
    assert.ok(data.version, `Missing version metadata for Minecraft ${version}`);
  });
}
