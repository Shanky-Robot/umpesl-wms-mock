module.exports = {
  "branches": [
    "main",
    { "name": "develop", "prerelease": "alpha" },
    { "name": "release/*", "prerelease": "beta" }
  ],
  "tagFormat": "v${version}",
  "plugins": [
    [
      "@semantic-release/commit-analyzer",
      {
        "releaseRules": [
          { "type": "feat", "release": "minor" },
          { "type": "cr", "release": "minor" },
          { "type": "fix", "release": "patch" },
          { "type": "hotfix", "release": "patch" },
          { "type": "misc", "release": "patch" },
          { "type": "chore", "release": false },
          { "type": "BREAKING CHANGE", "release": "major" }
        ]
      }
    ],
    "@semantic-release/release-notes-generator",
    "@semantic-release/changelog",
    "@semantic-release/git",
    "@semantic-release/github",
    [
      "@semantic-release/git",
      {
        assets: ["CHANGELOG.md", "package.json"]
      }
    ]
  ]
}