module.exports = {
    extends: ['@commitlint/config-conventional'],
    rules: {
      // Allow only custom types
      'type-enum': [
        2,
        'always',
        [
          'feat',
          'cr',
          'fix',
          'hotfix',
          'misc',
          'chore',
          'BREAKING CHANGE'
        ]
      ],
  
      // Enforce format: type: subject
      'type-case': [2, 'always', 'lower-case'],
      'type-empty': [2, 'never'],
      'subject-empty': [2, 'never'],
  
      // Optional: keep subject readable
      'subject-case': [0]
    }
};