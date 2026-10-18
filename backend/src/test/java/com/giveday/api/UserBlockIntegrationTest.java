package com.giveday.api;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.UserBlockRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
@Import(TestDataFactory.class)
class UserBlockIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TestDataFactory factory;

    @Autowired
    private UserBlockRepository blockRepository;

    @Autowired
    private AppUserRepository userRepository;

    @BeforeEach
    void clean() {
        blockRepository.deleteAll();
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

    @Test
    @DisplayName("Blocking, listing and unblocking a user")
    void blockListAndUnblock() throws Exception {
        AppUser blocker = factory.volunteer("blocker@example.com");
        AppUser target = factory.volunteer("target@example.com");
        MockHttpSession session = login("blocker@example.com");

        mockMvc.perform(post("/api/blocks").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("userId", target.getId().toString()))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.blockedUserId").value(target.getId().toString()));

        mockMvc.perform(get("/api/blocks").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].blockedUserId").value(target.getId().toString()));

        mockMvc.perform(delete("/api/blocks/" + target.getId()).with(csrf()).session(session))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/blocks").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    @DisplayName("A user cannot block themselves")
    void cannotBlockSelf() throws Exception {
        AppUser user = factory.volunteer("self@example.com");
        MockHttpSession session = login("self@example.com");

        mockMvc.perform(post("/api/blocks").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("userId", user.getId().toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("block.self"));
    }
}
