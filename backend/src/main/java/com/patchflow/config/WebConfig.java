package com.patchflow.config;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import java.util.Arrays;
import java.util.List;

@Configuration
@RequiredArgsConstructor
public class WebConfig implements WebMvcConfigurer {

    @Value("${app.upload-dir:D:/soft/upcl/office 2/patchflow-v2/backend/uploads}")
    private String uploadDir;

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        String resourceLocation;
        try {
            java.nio.file.Path dirPath = java.nio.file.Paths.get(uploadDir).toAbsolutePath().normalize();
            java.io.File dir = dirPath.toFile();
            if (!dir.exists()) {
                dir.mkdirs();
            }
            resourceLocation = dirPath.toUri().toString();
        } catch (Exception e) {
            System.err.println("Could not create upload directory: " + e.getMessage());
            String normalized = uploadDir.replace("\\", "/");
            resourceLocation = (normalized.startsWith("file:") ? normalized : "file:" + normalized);
        }
        if (!resourceLocation.endsWith("/")) {
            resourceLocation = resourceLocation + "/";
        }
        registry.addResourceHandler("/uploads/**")
                .addResourceLocations(resourceLocation);
    }

    @Value("${app.cors.allowed-origins:http://10.1.2.78:8082,http://localhost:5173}")
    private String allowedOriginsStr;

    /** CORS configuration — mirrors app.use(cors()) from Express. */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        
        // Clean the string to handle potential brackets or spaces
        String cleanOrigins = allowedOriginsStr.replaceAll("[\\[\\]\\s]", "");
        List<String> originsList = Arrays.asList(cleanOrigins.split(","));
        
        config.setAllowedOrigins(originsList);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }
}
