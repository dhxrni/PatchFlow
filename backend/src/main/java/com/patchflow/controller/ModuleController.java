package com.patchflow.controller;

import com.patchflow.config.Auth;
import com.patchflow.entity.AppModule;
import com.patchflow.entity.Project;
import com.patchflow.entity.User;
import com.patchflow.repository.AppModuleRepository;
import com.patchflow.repository.ProjectRepository;
import com.patchflow.repository.TaskRepository;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;


import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/modules")
@RequiredArgsConstructor
public class ModuleController {



    private final AppModuleRepository moduleRepository;
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final com.patchflow.repository.UserRepository userRepository;
    private final JdbcTemplate jdbcTemplate;

    private Project findOrCreateDefaultProject() {
        return projectRepository.findFirstBy().orElseGet(() ->
            projectRepository.save(Project.builder()
                    .projectName("PatchFlow Default Project")
                    .description("Auto-created default project for module management")
                    .build()));
    }

    private Map<String, Object> serialize(AppModule m) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", m.getModuleId());
        map.put("name", m.getModuleName());
        map.put("description", m.getDescription() != null ? m.getDescription() : "");
        map.put("isActive", m.isActive());
        map.put("projectId", m.getProjectId());
        if (m.getUsers() != null) {
            map.put("users", m.getUsers().stream().map(u -> {
                Map<String, Object> um = new LinkedHashMap<>();
                um.put("id", m.getModuleId() + "-" + u.getUserId());
                um.put("user", Map.of("id", u.getUserId(), "username", u.getUsername(), "name", u.getName(), "role", u.getRole()));
                return um;
            }).collect(Collectors.toList()));
        }
        return map;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<?> getModules(@RequestParam(defaultValue = "false") boolean includeUsers, HttpServletRequest req) {

        Auth.require(req);
        List<AppModule> modules = moduleRepository.findAllByOrderByModuleNameAsc();
        return ResponseEntity.ok(modules.stream().map(this::serialize).collect(Collectors.toList()));
    }

    @GetMapping("/hierarchy")
    @Transactional(readOnly = true)
    public ResponseEntity<?> getHierarchy(HttpServletRequest req) {
        Auth.requireRole(req, "SUPER_ADMIN");
        List<AppModule> modules = moduleRepository.findAllByOrderByModuleNameAsc();
        List<Map<String, Object>> result = modules.stream().map(m -> {
            List<Map<String, Object>> assignments = m.getUsers().stream().map(u ->
                    Map.<String, Object>of("id", m.getModuleId() + "-" + u.getUserId(),
                            "user", Map.of("id", u.getUserId(), "username", u.getUsername(), "name", u.getName(), "role", u.getRole()))
            ).collect(Collectors.toList());
            List<Map<String, Object>> managers   = assignments.stream().filter(a -> List.of("MANAGER","SUPER_ADMIN").contains(((Map<?,?>)a.get("user")).get("role"))).collect(Collectors.toList());
            List<Map<String, Object>> resources  = assignments.stream().filter(a -> "DEVELOPER".equals(((Map<?,?>)a.get("user")).get("role"))).collect(Collectors.toList());
            List<Map<String, Object>> testers    = assignments.stream().filter(a -> "TESTER".equals(((Map<?,?>)a.get("user")).get("role"))).collect(Collectors.toList());
            List<Map<String, Object>> deployers  = assignments.stream().filter(a -> "DEPLOYER".equals(((Map<?,?>)a.get("user")).get("role"))).collect(Collectors.toList());
            List<Map<String, Object>> verifiers  = assignments.stream().filter(a -> "VERIFIER".equals(((Map<?,?>)a.get("user")).get("role"))).collect(Collectors.toList());
            Map<String, Object> h = new LinkedHashMap<>();
            h.put("id", m.getModuleId()); h.put("name", m.getModuleName());
            h.put("description", m.getDescription() != null ? m.getDescription() : ""); h.put("isActive", m.isActive());
            h.put("counts", Map.of("managers", managers.size(), "resources", resources.size(), "testers", testers.size(), "deployers", deployers.size(), "verifiers", verifiers.size(), "totalAssignments", assignments.size()));
            h.put("managers", managers); h.put("resources", resources); h.put("testers", testers); h.put("deployers", deployers); h.put("verifiers", verifiers);
            return h;
        }).collect(Collectors.toList());
        return ResponseEntity.ok(result);
    }

    @GetMapping("/{moduleId}")
    @Transactional(readOnly = true)
    public ResponseEntity<?> getModule(@PathVariable String moduleId, HttpServletRequest req) {
        Auth.require(req);
        return moduleRepository.findById(moduleId)
                .map(m -> ResponseEntity.ok(serialize(m)))
                .orElse(ResponseEntity.status(HttpStatus.NOT_FOUND).body(null));
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> createModule(@RequestBody Map<String, String> body, HttpServletRequest req) {
        Auth.requireRole(req, "SUPER_ADMIN");
        String name = body.get("name");
        if (name == null || name.isBlank()) return ResponseEntity.badRequest().body(Map.of("error", "Module name is required"));
        if (moduleRepository.existsByModuleName(name)) return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Module name must be unique"));
        Project project = findOrCreateDefaultProject();
        AppModule m = AppModule.builder()
                .moduleName(name).description(body.getOrDefault("description", ""))
                .projectId(project.getProjectId()).isActive(true).build();
        return ResponseEntity.status(HttpStatus.CREATED).body(serialize(moduleRepository.save(m)));
    }

    @PatchMapping("/{moduleId}")
    @Transactional
    public ResponseEntity<?> updateModule(@PathVariable String moduleId, @RequestBody Map<String, Object> body, HttpServletRequest req) {
        Auth.requireRole(req, "SUPER_ADMIN");
        AppModule m = moduleRepository.findById(moduleId)
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(HttpStatus.NOT_FOUND, "Module not found"));
        if (body.containsKey("name") && body.get("name") != null) m.setModuleName((String) body.get("name"));
        if (body.containsKey("description")) m.setDescription((String) body.get("description"));
        if (body.containsKey("isActive")) m.setActive((Boolean) body.get("isActive"));
        return ResponseEntity.ok(serialize(moduleRepository.save(m)));
    }

    @PutMapping("/{moduleId}/users")
    @Transactional
    public ResponseEntity<?> updateModuleUsers(@PathVariable String moduleId, @RequestBody Map<String, Object> body, HttpServletRequest req) {
        User caller = Auth.require(req);
        String callerRole = caller.getRole();
        if (!"SUPER_ADMIN".equals(callerRole) && !"ADMIN".equals(callerRole) && !"MANAGER".equals(callerRole)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Forbidden"));
        }
        AppModule module = moduleRepository.findById(moduleId)
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(HttpStatus.NOT_FOUND, "Module not found"));
        if (body == null || !body.containsKey("userIds")) {
            return ResponseEntity.badRequest().body(Map.of("error", "userIds field is required"));
        }
        @SuppressWarnings("unchecked")
        List<?> rawList = (List<?>) body.get("userIds");
        if (rawList == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "userIds cannot be null"));
        }
        List<String> userIds = rawList.stream()
                .filter(Objects::nonNull)
                .map(Object::toString)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .collect(Collectors.toList());

        List<User> targetUsers = userIds.isEmpty() ? Collections.emptyList() : userRepository.findAllById(userIds);

        // Remove module from users who currently have it but are not in the new list
        List<User> currentUsers = module.getUsers();
        if (currentUsers != null) {
            for (User u : new ArrayList<>(currentUsers)) {
                if (!userIds.contains(u.getUserId())) {
                    try {
                        jdbcTemplate.update("DELETE FROM change_req_UserModules WHERE A = ? AND B = ?", moduleId, u.getUserId());
                    } catch (DataAccessException ex) {
                        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                                "error", "Cannot remove user from module: database user lacks DELETE permission on change_req_UserModules."));
                    }
                }
            }
        }
        // Add module to target users who do not already have it
        for (User u : targetUsers) {
            if (u.getModules().stream().noneMatch(m -> m.getModuleId().equals(moduleId))) {
                if (u.getModules().size() >= 5) {
                    return ResponseEntity.badRequest().body(Map.of("error", "User " + u.getName() + " already has maximum 5 modules assigned."));
                }
                Integer exists = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM change_req_UserModules WHERE A = ? AND B = ?",
                        Integer.class, moduleId, u.getUserId());
                if (exists == null || exists == 0) {
                    jdbcTemplate.update("INSERT INTO change_req_UserModules (A, B) VALUES (?, ?)", moduleId, u.getUserId());
                }
            }
        }
        return ResponseEntity.ok(serialize(moduleRepository.findById(moduleId).orElse(module)));
    }

    @DeleteMapping("/{moduleId}")
    public ResponseEntity<?> deleteModule(@PathVariable String moduleId, HttpServletRequest req) {
        Auth.requireRole(req, "SUPER_ADMIN");
        AppModule m = moduleRepository.findById(moduleId)
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(HttpStatus.NOT_FOUND, "Module not found"));
        long taskCount = taskRepository.countByModuleIdAndLifecycleStatusLessThan(moduleId, 100);
        if (taskCount > 0) return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "Cannot delete module: " + taskCount + " active patch(es) are linked to it. Deactivate the module instead."));
        m.setActive(false);
        moduleRepository.save(m);
        return ResponseEntity.ok(Map.of("success", true));
    }
}
