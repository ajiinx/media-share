import crypto from "crypto";

const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const TOKEN_LENGTH = 12;

export function generateFileToken() {
  let token = "";
  for (let i = 0; i < TOKEN_LENGTH; i++) {
    token += TOKEN_ALPHABET[crypto.randomInt(0, TOKEN_ALPHABET.length)];
  }
  return token;
}

export function isValidFileToken(token) {
  return typeof token === "string" && /^[A-Za-z0-9]{5}(?:[A-Za-z0-9]{7})?$/.test(token);
}
