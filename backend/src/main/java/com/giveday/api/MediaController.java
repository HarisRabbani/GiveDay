package com.giveday.api;

import com.giveday.dto.MediaResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.MediaService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.UUID;

@RestController
@RequestMapping("/api/media")
@Tag(name = "Media", description = "Image upload and delivery")
public class MediaController {

    private final MediaService mediaService;
    private final CurrentUser currentUser;

    public MediaController(MediaService mediaService, CurrentUser currentUser) {
        this.mediaService = mediaService;
        this.currentUser = currentUser;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    @Operation(summary = "Upload an image")
    public MediaResponse upload(@RequestParam("file") MultipartFile file) {
        return mediaService.upload(currentUser.requireId(), file);
    }

    @GetMapping("/{id}/file")
    @Operation(summary = "Fetch a full-size image")
    public ResponseEntity<InputStreamResource> file(@PathVariable UUID id) {
        return serve(id, false);
    }

    @GetMapping("/{id}/thumbnail")
    @Operation(summary = "Fetch a thumbnail")
    public ResponseEntity<InputStreamResource> thumbnail(@PathVariable UUID id) {
        return serve(id, true);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete an uploaded image")
    public void delete(@PathVariable UUID id) {
        mediaService.delete(currentUser.requireId(), id);
    }

    private ResponseEntity<InputStreamResource> serve(UUID id, boolean thumbnail) {
        MediaService.StoredImage image = mediaService.read(id, thumbnail);

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.contentType()))
                .contentLength(image.sizeBytes())
                // Media is immutable once stored: a new upload gets a new id, so a long
                // cache lifetime is safe and keeps search result pages cheap.
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
                // Belt and braces: never let a stored file be sniffed into something active.
                .header("X-Content-Type-Options", "nosniff")
                .body(new InputStreamResource(image.content()));
    }
}
