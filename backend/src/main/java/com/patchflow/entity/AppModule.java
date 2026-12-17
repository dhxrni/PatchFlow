package com.patchflow.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.ArrayList;
import java.util.List;

@Entity
// @Table(name = "Module")
@Table(name = "change_req_Module")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AppModule {

    @Id
    @Column(name = "moduleId", length = 36, updatable = false, nullable = false)
    private String moduleId;

    @Column(name = "projectId", length = 36, nullable = false)
    private String projectId;

    @Column(name = "moduleName", nullable = false, unique = true)
    private String moduleName;

    @Column(name = "description")
    private String description;

    @Builder.Default
    @Column(name = "isActive", nullable = false)
    @JdbcTypeCode(SqlTypes.TINYINT)
    private boolean isActive = true;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "projectId", insertable = false, updatable = false)
    private Project project;

    @OneToMany(mappedBy = "module")
    @Builder.Default
    private List<Task> tasks = new ArrayList<>();

    @ManyToMany(mappedBy = "modules")
    @Builder.Default
    private List<User> users = new ArrayList<>();

    @PrePersist
    protected void onCreate() {
        if (this.moduleId == null)
            this.moduleId = java.util.UUID.randomUUID().toString();
    }
}
