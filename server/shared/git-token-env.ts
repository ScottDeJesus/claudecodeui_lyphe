// The one way the server hands a GitHub token to a git child process.
//
// The token never goes into the URL (git would store it as remote.origin.url in
// <clone>/.git/config) nor onto argv (visible in the process table). Instead git is
// given, through GIT_CONFIG_COUNT/KEY/VALUE for this one command only, an empty
// credential.helper (dropping any helper the user configured, so the token is not
// saved to a keychain) followed by a one-shot helper that reads the token from an
// environment variable. Nothing of it is written to disk.
const TOKEN_ENV_VARIABLE = 'CLOUDCLI_GITHUB_TOKEN';

export function githubTokenGitEnv(githubToken: string): Record<string, string> {
  return {
    GIT_CONFIG_COUNT: '2',
    GIT_CONFIG_KEY_0: 'credential.helper',
    GIT_CONFIG_VALUE_0: '',
    GIT_CONFIG_KEY_1: 'credential.helper',
    GIT_CONFIG_VALUE_1: '!f() { echo username=x-access-token; echo "password=$CLOUDCLI_GITHUB_TOKEN"; }; f',
    [TOKEN_ENV_VARIABLE]: githubToken,
    GIT_TERMINAL_PROMPT: '0',
  };
}
