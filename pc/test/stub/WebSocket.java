package dev.ofir.companion;
final class WebSocket { static final class Base64 { static String encode(byte[] d) { return java.util.Base64.getEncoder().encodeToString(d); } static byte[] decode(String s) { return java.util.Base64.getDecoder().decode(s); } } }
