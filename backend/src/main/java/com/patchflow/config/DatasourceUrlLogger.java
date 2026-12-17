package com.patchflow.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

@Configuration
public class DatasourceUrlLogger implements ApplicationListener<ApplicationReadyEvent> {

    private static final Logger log = LoggerFactory.getLogger(DatasourceUrlLogger.class);

    @Override
    public void onApplicationEvent(ApplicationReadyEvent event) {
        String url = event.getApplicationContext().getEnvironment().getProperty("spring.datasource.url");
        if (url != null) {
            log.info("Resolved datasource URL: {}", maskCredentials(url));
        }
    }

    private String maskCredentials(String url) {
        // Defensive: mask user:password@ if ever embedded directly in the URL.
        return url.replaceAll("://([^:/?@]+):([^@/?]+)@", "://$1:***@");
    }
}
