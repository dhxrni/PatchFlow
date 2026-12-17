package com.patchflow.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

import java.util.Collections;

/**
 * Defensive normalization: if spring.datasource.url resolves without a
 * "jdbc:" prefix (e.g. a misconfigured upstream env var), prepend it before
 * DataSourceAutoConfiguration builds the connection pool.
 */
public class DatasourceUrlEnvironmentPostProcessor implements EnvironmentPostProcessor, Ordered {

    private static final String PROPERTY = "spring.datasource.url";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        String url;
        try {
            url = environment.getProperty(PROPERTY);
        } catch (IllegalArgumentException e) {
            // Placeholder (e.g. ${SPRING_DATASOURCE_URL}) couldn't be resolved locally —
            // nothing to normalize, treat the same as "not present".
            return;
        }
        if (url != null && !url.isBlank() && !url.startsWith("jdbc:")) {
            String normalized = "jdbc:" + url;
            environment.getPropertySources().addFirst(
                new MapPropertySource("datasourceUrlNormalizer",
                    Collections.singletonMap(PROPERTY, normalized)));
        }
    }

    @Override
    public int getOrder() {
        // Run after ConfigDataEnvironmentPostProcessor so application.yml's
        // ${SPRING_DATASOURCE_URL} placeholder is already resolved.
        return Ordered.LOWEST_PRECEDENCE;
    }
}
