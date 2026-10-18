package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.MediaModerationStatus;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.dto.AttachOrganisationImageRequest;
import com.giveday.dto.MediaResponse;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.UUID;

import javax.imageio.ImageIO;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * An organisation's profile images.
 *
 * <p>The write path did not exist: the DTO, repository and mapper were all present but
 * nothing ever saved a row, so an organisation could never actually put a logo or a photo on
 * its profile. These tests cover the path that replaced that, and in particular the two
 * things that matter beyond "it saves": a new image must reach the moderation queue before
 * the public can see it, and somebody outside the organisation must not be able to change
 * its profile.
 */
@Import(TestDataFactory.class)
class OrganisationImageIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private MediaService mediaService;
    @Autowired
    private TestDataFactory fixtures;

    private String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@example.com";
    }

    /** A real PNG, so the upload passes the same content sniffing every upload does. */
    private MockMultipartFile pngFile(String name) throws Exception {
        BufferedImage image = new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        graphics.setColor(Color.DARK_GRAY);
        graphics.fillRect(0, 0, 64, 64);
        graphics.dispose();

        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "png", bytes);
        return new MockMultipartFile("file", name + ".png", "image/png", bytes.toByteArray());
    }

    private record Scene(Organisation organisation, AppUser member) {
    }

    private Scene scene(String name) {
        Organisation organisation = fixtures.verifiedOrganisation(name + " Trust");
        AppUser member = fixtures.volunteer(unique(name + "-member"));
        fixtures.member(organisation, member, OrganisationRole.ADMIN);
        return new Scene(organisation, member);
    }

    @Test
    @DisplayName("A member can put an image on the profile, and it waits for moderation first")
    void aMemberCanAttachAnImageAndItAwaitsModeration() throws Exception {
        Scene scene = scene("Gallery");

        MediaResponse uploaded = mediaService.upload(scene.member().getId(), pngFile("logo"));
        var attached = mediaService.attachToOrganisation(scene.member().getId(),
                scene.organisation().getId(),
                new AttachOrganisationImageRequest(uploaded.id(), "Our team at work", 0));

        assertThat(attached.mediaId()).isEqualTo(uploaded.id());
        assertThat(attached.caption()).isEqualTo("Our team at work");

        // The point of the media queue: nothing an organisation uploads is public until an
        // administrator has looked at it.
        assertThat(attached.moderationStatus()).isEqualTo(MediaModerationStatus.PENDING_APPROVAL);

        assertThat(mediaService.listOrganisationImages(scene.organisation().getId())).hasSize(1);
    }

    @Test
    @DisplayName("Somebody outside the organisation cannot touch its profile images")
    void aNonMemberCannotAttachOrRemove() throws Exception {
        Scene scene = scene("Closed");
        AppUser outsider = fixtures.volunteer(unique("image-outsider"));

        MediaResponse uploaded = mediaService.upload(scene.member().getId(), pngFile("theirs"));
        var attached = mediaService.attachToOrganisation(scene.member().getId(),
                scene.organisation().getId(),
                new AttachOrganisationImageRequest(uploaded.id(), null, 0));

        MediaResponse outsiderUpload = mediaService.upload(outsider.getId(), pngFile("mine"));
        assertThatThrownBy(() -> mediaService.attachToOrganisation(outsider.getId(),
                scene.organisation().getId(),
                new AttachOrganisationImageRequest(outsiderUpload.id(), "Not mine to add", 0)))
                .isInstanceOf(ApiException.class);

        assertThatThrownBy(() -> mediaService.detachFromOrganisation(outsider.getId(),
                scene.organisation().getId(), attached.id()))
                .isInstanceOf(ApiException.class);

        // The refusals must have prevented the changes, not merely reported them.
        assertThat(mediaService.listOrganisationImages(scene.organisation().getId())).hasSize(1);
    }

    @Test
    @DisplayName("The same image cannot be added to one profile twice")
    void theSameImageCannotBeAttachedTwice() throws Exception {
        Scene scene = scene("Duplicate");
        MediaResponse uploaded = mediaService.upload(scene.member().getId(), pngFile("once"));

        mediaService.attachToOrganisation(scene.member().getId(), scene.organisation().getId(),
                new AttachOrganisationImageRequest(uploaded.id(), null, 0));

        assertThatThrownBy(() -> mediaService.attachToOrganisation(scene.member().getId(),
                scene.organisation().getId(),
                new AttachOrganisationImageRequest(uploaded.id(), null, 1)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("already");
    }

    @Test
    @DisplayName("A member can take an image off the profile again")
    void aMemberCanRemoveAnImage() throws Exception {
        Scene scene = scene("Removable");
        MediaResponse uploaded = mediaService.upload(scene.member().getId(), pngFile("temporary"));
        var attached = mediaService.attachToOrganisation(scene.member().getId(),
                scene.organisation().getId(),
                new AttachOrganisationImageRequest(uploaded.id(), null, 0));

        mediaService.detachFromOrganisation(scene.member().getId(),
                scene.organisation().getId(), attached.id());

        assertThat(mediaService.listOrganisationImages(scene.organisation().getId())).isEmpty();
    }
}
