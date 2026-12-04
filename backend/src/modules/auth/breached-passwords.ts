const COMMON_BREACHED_PASSWORDS = new Set([
  "1234567890",
  "12345678901",
  "123456789012",
  "0987654321",
  "1111111111",
  "0000000000",
  "password123",
  "password1234",
  "password1!",
  "qwerty1234",
  "qwertyuiop",
  "asdfghjkl;",
  "zxcvbnm,./",
  "letmein123",
  "welcome123",
  "admin12345",
  "administrator",
  "iloveyou12",
  "sunshine12",
  "princess12",
  "football12",
  "baseball12",
  "dragon1234",
  "monkey1234",
  "shadow1234",
  "master1234",
  "superman12",
  "batman1234",
  "trustno123",
  "passw0rd12",
  "p@ssword12",
  "p@ssw0rd12",
  "changeme12",
  "qwerty12345",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "zaq12wsxcde3",
  "abc1234567",
  "abcdefghij",
  "jobtrail123",
]);

export function isBreachedPassword(password: string): boolean {
  const lower = password.toLowerCase().trim();
  if (COMMON_BREACHED_PASSWORDS.has(lower)) return true;
  // Reject passwords consisting of a single repeated character
  if (lower.length > 0 && new Set(lower).size === 1) return true;
  return false;
}
