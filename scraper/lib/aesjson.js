// Decrypt the CryptoJS AES-JSON format that graph.hangout.audio returns.
// The client sends a random key with each request and the server encrypts the
// file with it, so decryption only needs the key we chose. Format reference:
// https://github.com/brainfoolong/cryptojs-aes-php

import crypto from "node:crypto";

// OpenSSL's EVP_BytesToKey with MD5, which is how CryptoJS derives a key and IV
// from a passphrase and salt.
function deriveKeyAndIv(passphrase, salt, keyLength = 32, ivLength = 16) {
  let derived = Buffer.alloc(0);
  let block = Buffer.alloc(0);
  while (derived.length < keyLength + ivLength) {
    const hash = crypto.createHash("md5");
    hash.update(block);
    hash.update(passphrase);
    hash.update(salt);
    block = hash.digest();
    derived = Buffer.concat([derived, block]);
  }
  return {
    key: derived.subarray(0, keyLength),
    iv: derived.subarray(keyLength, keyLength + ivLength),
  };
}

export function decryptAesJson(payload, password) {
  const parsed = JSON.parse(payload);
  const ciphertext = Buffer.from(parsed.ct, "base64");
  const salt = Buffer.from(parsed.s, "hex");
  const { key, iv } = deriveKeyAndIv(Buffer.from(password, "utf8"), salt);
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  // The formatter JSON-encodes the value before encrypting, so decode it back.
  return JSON.parse(plaintext.toString("utf8"));
}

export function randomKey() {
  return crypto.randomUUID();
}
