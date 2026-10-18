package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Notification;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.NotificationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class NotificationIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private com.fasterxml.jackson.databind.ObjectMapper objectMapper;

    @Autowired
    private TestDataFactory factory;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private AppUserRepository userRepository;

    @BeforeEach
    void clean() {
        notificationRepository.deleteAll();
        userRepository.deleteAll();
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private MockHttpSession login(String email) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", email, "password", TestDataFactory.PASSWORD))))
                .andExpect(status().isOk());
        return session;
    }

    @Transactional
    protected UUID notify(AppUser user, String title) {
        Notification notification = new Notification();
        notification.setUser(userRepository.findById(user.getId()).orElseThrow());
        notification.setType("BOOKING_ACCEPTED");
        notification.setTitle(title);
        notification.setBody("Details");
        notificationRepository.save(notification);
        return notification.getId();
    }

    @Test
    @DisplayName("List, mark one read, mark all read and delete are all owner-scoped")
    void notificationLifecycle() throws Exception {
        AppUser owner = factory.volunteer("owner@example.com");
        AppUser stranger = factory.volunteer("stranger@example.com");
        UUID first = notify(owner, "First");
        UUID second = notify(owner, "Second");

        MockHttpSession ownerSession = login("owner@example.com");
        MockHttpSession strangerSession = login("stranger@example.com");

        mockMvc.perform(get("/api/notifications").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems").value(2));

        mockMvc.perform(get("/api/notifications/unread-count").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(2));

        // A stranger cannot act on someone else's notification.
        mockMvc.perform(post("/api/notifications/" + first + "/read").with(csrf()).session(strangerSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/notifications/" + first).with(csrf()).session(strangerSession))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/notifications/" + first + "/read").with(csrf()).session(ownerSession))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/notifications/unread-count").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(1));

        mockMvc.perform(post("/api/notifications/read-all").with(csrf()).session(ownerSession))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/notifications/unread-count").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(0));

        mockMvc.perform(delete("/api/notifications/" + second).with(csrf()).session(ownerSession))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/notifications").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems").value(1));
    }
}
