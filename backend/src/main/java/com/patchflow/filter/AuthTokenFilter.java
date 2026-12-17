package com.patchflow.filter;

import com.patchflow.entity.Session;
import com.patchflow.entity.User;
import com.patchflow.repository.SessionRepository;
import com.patchflow.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import java.util.List;
import java.util.Collections;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;

/**
 * Replaces auth.middleware.ts.
 * Reads the Bearer token from the Authorization header, hashes it with SHA-256,
 * looks it up in the Session table, and attaches the authenticated user to the request.
 */
@Component
@RequiredArgsConstructor
public class AuthTokenFilter extends OncePerRequestFilter {

    

    public static final String USER_ATTR = "authenticatedUser";

    private final SessionRepository sessionRepository;
    private final UserRepository userRepository;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {

        String authHeader = request.getHeader("Authorization");
        System.out.println("[DEBUG AuthTokenFilter] Method: " + request.getMethod() + " URI: " + request.getRequestURI() + " AuthHeader: " + (authHeader != null ? "PRESENT" : "MISSING"));
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7);
            String tokenHash = sha256(token);
            
            Optional<Session> sessionOpt = sessionRepository.findByTokenHash(tokenHash);
            System.out.println("[DEBUG AuthTokenFilter] Session present: " + sessionOpt.isPresent());
            if (sessionOpt.isPresent()) {
                Session session = sessionOpt.get();
                boolean valid = session.getExpiresAt().isAfter(Instant.now());
                System.out.println("[DEBUG AuthTokenFilter] Session valid: " + valid);
                if (valid) {
                    Optional<User> userOpt = userRepository.findById(session.getUserId());
                    System.out.println("[DEBUG AuthTokenFilter] User present: " + userOpt.isPresent());
                    if (userOpt.isPresent() && userOpt.get().isActive()) {
                        User user = userOpt.get();
                        System.out.println("[DEBUG AuthTokenFilter] Authenticated user: " + user.getUsername() + " Role: " + user.getRole() + " ID: " + user.getUserId());

                        List<SimpleGrantedAuthority> authorities = Collections.singletonList(
                                new SimpleGrantedAuthority("ROLE_" + user.getRole()));
                        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                                user, null, authorities);
                        SecurityContextHolder.getContext().setAuthentication(auth);

                        request.setAttribute(USER_ATTR, user);
                        try {
                            sessionRepository.deleteExpiredByUserId(user.getUserId(), Instant.now());
                        } catch (Exception ignored) {}
                    }
                }
            }
        }

        chain.doFilter(request, response);
    }

    public static String sha256(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 not available", e);
        }
    }
}
