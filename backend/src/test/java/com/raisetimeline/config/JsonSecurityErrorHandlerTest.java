package com.raisetimeline.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import tools.jackson.databind.json.JsonMapper;

/** Spring Security が 403 で断ったときも、共通の包みで返すことを確かめる。 */
class JsonSecurityErrorHandlerTest {

    @Test
    @DisplayName("403 は FORBIDDEN の文を共通の包みで返す")
    void accessDeniedIsWrapped() throws Exception {
        var handler = new JsonSecurityErrorHandler(JsonMapper.builder().build());
        var response = new MockHttpServletResponse();

        handler.handle(new MockHttpServletRequest(), response, new AccessDeniedException("x"));

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(response.getContentAsString())
                .contains("\"success\":false")
                .contains("\"code\":\"FORBIDDEN\"");
    }
}
