package com.patchflow.config;

import com.patchflow.filter.AuthTokenFilter;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * AuthTokenFilter is a @Component, so Spring Boot would otherwise also
 * auto-register it as a standalone container-level servlet filter (mapped
 * to /*) in addition to its intended position inside Spring Security's
 * chain (wired via SecurityConfig#addFilterBefore). That duplicate pass
 * runs after Security's CorsFilter has already handled a request and can
 * clobber a response it already committed to (e.g. wiping CORS headers on
 * a preflight that falls through to a 405). Disabling the auto-registration
 * here leaves the Security-chain instance as the only one that runs.
 */
@Configuration
public class FilterRegistrationConfig {

    @Bean
    public FilterRegistrationBean<AuthTokenFilter> authTokenFilterRegistration(AuthTokenFilter filter) {
        FilterRegistrationBean<AuthTokenFilter> registration =
                new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }
}
