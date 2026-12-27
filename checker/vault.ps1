# Windows' own stores: the Credential Manager for the password, and encryption
# tied to this Windows account for the rest. Text travels as base64 UTF-8.
param([Parameter(Mandatory)][ValidateSet('ask', 'get', 'protect', 'unprotect')][string]$Do, [string]$Target)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Vault {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Credential {
    public int Flags, Type; public string TargetName, Comment; public long LastWritten;
    public int BlobSize; public IntPtr Blob; public int Persist, AttributeCount; public IntPtr Attributes;
    public string TargetAlias, UserName;
  }
  [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWriteW(ref Credential c, int flags);
  [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredReadW(string target, int type, int flags, out IntPtr c);
  [DllImport("advapi32")] static extern void CredFree(IntPtr c);
  public static void Write(string target, string user, string password) {
    var blob = Marshal.StringToCoTaskMemUni(password);
    try {
      var c = new Credential { Type = 1, TargetName = target, UserName = user, Blob = blob, BlobSize = password.Length * 2, Persist = 2 };
      if (!CredWriteW(ref c, 0)) throw new System.ComponentModel.Win32Exception();
    } finally { Marshal.ZeroFreeCoTaskMemUnicode(blob); }
  }
  public static string[] Read(string target) {
    IntPtr p;
    if (!CredReadW(target, 1, 0, out p)) return null;
    try {
      var c = (Credential)Marshal.PtrToStructure(p, typeof(Credential));
      return new[] { c.UserName, Marshal.PtrToStringUni(c.Blob, c.BlobSize / 2) };
    } finally { CredFree(p); }
  }
}
'@
function ConvertTo-Text([string]$s) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)) }

switch ($Do) {
  'ask' {
    $c = $Host.UI.PromptForCredential('Blackboard 로그인', '아주대 포털 ID와 비밀번호 (ID는 @ajou.ac.kr 없이)', '', '')
    if (-not $c -or -not $c.UserName -or $c.Password.Length -eq 0) { exit 3 }
    $user = $c.UserName.TrimStart('\').Trim()
    # The window hides what is typed, and a wrong password counts against the account.
    $again = $Host.UI.PromptForCredential('비밀번호 확인', '같은 비밀번호를 한 번 더 입력하세요', $user, '')
    if (-not $again) { exit 3 }
    if ($again.GetNetworkCredential().Password -cne $c.GetNetworkCredential().Password) { exit 4 }
    [Vault]::Write($Target, $user, $c.GetNetworkCredential().Password)
    'ok'
  }
  'get' {
    $c = [Vault]::Read($Target)
    if ($null -eq $c) { exit 3 }
    (ConvertTo-Text $c[0]) + ' ' + (ConvertTo-Text $c[1])
  }
  'protect' {
    [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String([Console]::In.ReadToEnd()), $null, 'CurrentUser'))
  }
  'unprotect' {
    [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String([Console]::In.ReadToEnd()), $null, 'CurrentUser'))
  }
}
